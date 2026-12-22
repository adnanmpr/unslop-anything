"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const { scan, scanSource, rules, isSlopHue, main, blankComments } = require("../skills/unslop-anything/scripts/detect.js");

const fixtures = path.join(__dirname, "fixtures");

test("the README rule count matches the detector", () => {
  const readme = require("node:fs").readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
  const stated = readme.match(/(\d+) detector rules/);
  assert.ok(stated, "README no longer states 'N detector rules'");
  assert.strictEqual(Number(stated[1]), rules.length);
});
const rulesIn = (file) => new Set(scan([path.join(fixtures, "slop", file)]).findings.map((f) => f.rule));

test("clean fixtures produce no findings", () => {
  const { findings, filesScanned } = scan([path.join(fixtures, "clean")]);
  assert.strictEqual(filesScanned, 5);
  assert.deepStrictEqual(findings, []);
});

test("React Native slop is caught", () => {
  const found = rulesIn("HomeScreen.tsx");
  for (const id of [
    "slop-gradient", "gradient-text", "template-theme", "nested-cards", "status-dot", "unvirtualized-list",
    "fixed-text-size", "emoji-icon", "sparkle-icon", "oops-error", "buzzword-copy",
    "welcome-back", "vague-button", "invented-stat", "glow-shadow", "hover-only",
    "keyboard-cover", "back-gesture", "drawer-nav",
  ]) assert.ok(found.has(id), `missing ${id}`);
});

test("SwiftUI slop is caught", () => {
  const found = rulesIn("Dashboard.swift");
  for (const id of ["unvirtualized-list", "status-dot", "fixed-text-size", "slop-gradient", "gradient-text", "glow-shadow", "back-gesture", "drawer-nav", "safe-area-off", "tracked-caps-label", "vague-button"]) {
    assert.ok(found.has(id), `missing ${id}`);
  }
});

test("UIKit slop is caught", () => {
  const found = rulesIn("ViewController.swift");
  for (const id of ["fixed-text-size", "back-gesture"]) {
    assert.ok(found.has(id), `missing ${id}`);
  }
});

test("back-gesture flags a force-unwrapped interactivePopGestureRecognizer (issue #461)", () => {
  const lines = (src, file = "Back.swift") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "back-gesture").map((f) => f.line);
  const src = "import UIKit\nfunc a() { navigationController!.interactivePopGestureRecognizer!.isEnabled = false }\nfunc b() { navigationController?.interactivePopGestureRecognizer?.isEnabled = false }\nfunc c() { navigationController?.interactivePopGestureRecognizer?.isEnabled = true }\n";
  assert.deepStrictEqual(lines(src), [2, 3]);
  assert.deepStrictEqual(lines("navigationController!.interactivePopGestureRecognizer!.isEnabled = falseAlarm\n"), []);
});

test("Compose slop is caught", () => {
  const found = rulesIn("MainScreen.kt");
  for (const id of ["template-theme", "unvirtualized-list", "nested-cards", "status-dot", "drawer-nav", "back-gesture", "vague-button", "gradient-text", "glow-shadow"]) {
    assert.ok(found.has(id), `missing ${id}`);
  }
});

test("Flutter slop is caught", () => {
  const found = rulesIn("home.dart");
  for (const id of ["template-theme", "back-gesture", "unvirtualized-list", "nested-cards", "status-dot", "fixed-text-size", "vague-button", "gradient-text", "glow-shadow"]) {
    assert.ok(found.has(id), `missing ${id}`);
  }
});

test("Android XML slop is caught", () => {
  const found = new Set(scan([path.join(fixtures, "slop", "android")]).findings.map((f) => f.rule));
  for (const id of ["fixed-text-size", "back-gesture", "emoji-icon"]) {
    assert.ok(found.has(id), `missing ${id}`);
  }
});

test("every rule has a fixture that triggers it", () => {
  const all = new Set(scan([path.join(fixtures, "slop")], { platform: "mobile" }).findings.map((f) => f.rule));
  for (const rule of rules) assert.ok(all.has(rule.id), `no fixture for ${rule.id}`);
});

test("breadcrumbs-in-app reads Ionic breadcrumbs (issue #1193)", () => {
  const rules = (s, f, kind = "mobile") => scanSource(s, f, { kind }).filter((x) => x.rule === "breadcrumbs-in-app").map((x) => x.rule + ":" + x.line);
  assert.deepStrictEqual(rules('<IonBreadcrumbs>\n <IonBreadcrumb href="/home">Home</IonBreadcrumb>\n <IonBreadcrumb>Orders</IonBreadcrumb>\n</IonBreadcrumbs>\n', "OrderPage.tsx"), ["breadcrumbs-in-app:1"]);
  assert.deepStrictEqual(rules('<ion-breadcrumbs>\n <ion-breadcrumb href="/home">Home</ion-breadcrumb>\n</ion-breadcrumbs>\n', "order.page.html"), ["breadcrumbs-in-app:1"]);
  assert.deepStrictEqual(rules("<template><ion-breadcrumbs><ion-breadcrumb>Home</ion-breadcrumb></ion-breadcrumbs></template>\n", "OrderPage.vue"), ["breadcrumbs-in-app:1"]);
  assert.deepStrictEqual(rules("<Breadcrumbs />\n", "OrderPage.tsx"), ["breadcrumbs-in-app:1"]);
  // Vue kits a Capacitor app uses (issue #1362): Quasar, Vuetify and Element Plus, in
  // kebab-case and PascalCase, once per file.
  assert.deepStrictEqual(rules('<template>\n <q-breadcrumbs><q-breadcrumbs-el label="Orders" /><q-breadcrumbs-el label="#1042" /></q-breadcrumbs>\n</template>\n', "Order.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<template>\n <v-breadcrumbs :items=\"['Billing', 'Invoices']\" />\n</template>\n", "Invoice.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<template>\n <el-breadcrumb><el-breadcrumb-item>Account</el-breadcrumb-item></el-breadcrumb>\n</template>\n", "Profile.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules('<template>\n <QBreadcrumbs><QBreadcrumbsEl label="Orders" /></QBreadcrumbs>\n</template>\n', "Order.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<template>\n <VBreadcrumbs :items=\"items\" />\n</template>\n", "Invoice.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<template>\n <ElBreadcrumb><ElBreadcrumbItem>Account</ElBreadcrumbItem></ElBreadcrumb>\n</template>\n", "Profile.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<template>\n <n-breadcrumb><n-breadcrumb-item>Home</n-breadcrumb-item></n-breadcrumb>\n</template>\n", "Nav.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<template>\n <a-breadcrumb><a-breadcrumb-item>Home</a-breadcrumb-item></a-breadcrumb>\n</template>\n", "Nav.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<template>\n <UBreadcrumb :links=\"links\" />\n</template>\n", "Nav.vue"), ["breadcrumbs-in-app:2"]);
  assert.deepStrictEqual(rules("<p-breadcrumb [model]=\"items\"></p-breadcrumb>\n", "nav.component.html"), ["breadcrumbs-in-app:1"]);
  assert.deepStrictEqual(rules("<nz-breadcrumb><nz-breadcrumb-item>Home</nz-breadcrumb-item></nz-breadcrumb>\n", "nav.component.html"), ["breadcrumbs-in-app:1"]);
  assert.deepStrictEqual(rules("<sl-breadcrumb><sl-breadcrumb-item>Home</sl-breadcrumb-item></sl-breadcrumb>\n", "nav.html"), ["breadcrumbs-in-app:1"]);
  assert.deepStrictEqual(rules("<SlBreadcrumb><SlBreadcrumbItem>Home</SlBreadcrumbItem></SlBreadcrumb>\n", "Nav.tsx"), ["breadcrumbs-in-app:1"]);
  assert.deepStrictEqual(rules("<PBreadcrumb :model=\"items\" />\n", "Nav.vue"), ["breadcrumbs-in-app:1"]);
  // Only the kit tags: another tag that only contains breadcrumbs in its name is not one of them.
  assert.deepStrictEqual(rules("<template>\n <app-breadcrumbs-hint />\n <x-q-breadcrumbs />\n <VBreadcrumbsHint />\n</template>\n", "Hint.vue"), []);
  // Still mobile only: a website keeps its breadcrumbs.
  assert.deepStrictEqual(rules('<template>\n <q-breadcrumbs><q-breadcrumbs-el label="Orders" /></q-breadcrumbs>\n</template>\n', "Order.vue", "web"), []);
  assert.deepStrictEqual(rules("<template>\n <el-breadcrumb><el-breadcrumb-item>Account</el-breadcrumb-item></el-breadcrumb>\n</template>\n", "Profile.vue", "web"), []);
  assert.deepStrictEqual(rules('<ion-breadcrumbs>\n <ion-breadcrumb href="/home">Home</ion-breadcrumb>\n</ion-breadcrumbs>\n', "order.page.html", "web"), []);
  assert.deepStrictEqual(rules('<nav aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li></ol></nav>\n', "index.html", "web"), []);
});

test("breadcrumbs-in-app reports a trail once per file, in a mobile project", () => {
  const rulesFor = (src, file, kind = "mobile") => scanSource(src, file, { kind }).map((f) => f.rule);
  // antd's container plus three items is one finding, not four (the reason the first
  // attempt was closed).
  assert.deepStrictEqual(rulesFor("<Breadcrumb><Breadcrumb.Item>Home</Breadcrumb.Item><Breadcrumb.Item>Cart</Breadcrumb.Item><Breadcrumb.Item>Pay</Breadcrumb.Item></Breadcrumb>\n", "a.tsx"), ["breadcrumbs-in-app"]);
  assert.deepStrictEqual(rulesFor("<Breadcrumbs><Link>Home</Link><Typography>Cart</Typography></Breadcrumbs>\n", "a.tsx"), ["breadcrumbs-in-app"]);
  assert.deepStrictEqual(rulesFor("<Breadcrumb><BreadcrumbItem><BreadcrumbLink>Home</BreadcrumbLink></BreadcrumbItem></Breadcrumb>\n", "a.tsx"), ["breadcrumbs-in-app"]);
  assert.deepStrictEqual(rulesFor('Breadcrumbs { Text("Home") }\n', "a.kt"), ["breadcrumbs-in-app"]);
  // A website keeps its trail, and a declaration is not a component.
  assert.deepStrictEqual(rulesFor("<Breadcrumbs items={items} />\n", "a.tsx", "web"), []);
  assert.deepStrictEqual(rulesFor("interface Breadcrumb { label: string }\n", "a.tsx"), []);
  assert.deepStrictEqual(rulesFor("function Breadcrumbs(items) {}\n", "a.tsx"), []);
});

test("breadcrumbs-in-app skips a Sentry Breadcrumb(...), a crash-report log entry (issue #1085)", () => {
  const crumbs = (src, file) => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "breadcrumbs-in-app").map((f) => f.line);
  assert.deepStrictEqual(crumbs('import io.sentry.Breadcrumb\nimport io.sentry.Sentry\n\nfun onLogin() {\n  val crumb = Breadcrumb()\n  crumb.message = "Login"\n  Sentry.addBreadcrumb(crumb)\n}\n', "Auth.kt"), []);
  assert.deepStrictEqual(crumbs('import Sentry\n\nfunc onLogin() {\n  let crumb = Breadcrumb(level: .info, category: "auth")\n  SentrySDK.addBreadcrumb(crumb)\n}\n', "Auth.swift"), []);
  assert.deepStrictEqual(crumbs("import 'package:sentry_flutter/sentry_flutter.dart';\n\nvoid onLogin() {\n  Sentry.addBreadcrumb(Breadcrumb(message: 'Login'));\n}\n", "auth.dart"), []);
  assert.deepStrictEqual(crumbs("import 'package:sentry/sentry.dart';\n\nfinal crumb = Breadcrumb(message: 'Login');\n", "log.dart"), []);
  // A Sentry package URI in an ordinary string is not an import.
  assert.deepStrictEqual(crumbs("const sdkUri = 'package:sentry/sentry.dart';\nWidget path() => Breadcrumb(items: items);\n", "path.dart"), [2]);
  // Without a Sentry import the same call is still a component, and a Compose
  // Breadcrumbs { } or a JSX trail still reports next to a Sentry import.
  assert.deepStrictEqual(crumbs('Breadcrumb(items = listOf("Home", "Cart"))\n', "Path.kt"), [1]);
  assert.deepStrictEqual(crumbs('import io.sentry.Sentry\n\nBreadcrumbs { Text("Home") }\n', "Path.kt"), [3]);
  assert.deepStrictEqual(crumbs("<Breadcrumbs>\n  <Link>Home</Link>\n</Breadcrumbs>\n", "Settings.tsx"), [1]);
});

test("safe-area-off flags .ignoresSafeArea(.all) forms, not backgrounds", () => {
  const flagged = [
    "VStack { }.ignoresSafeArea(.all)",
    "VStack { }.ignoresSafeArea(.container, edges: .all)",
    "VStack { }.ignoresSafeArea(edges: .all)",
  ];
  for (const src of flagged) {
    assert.deepStrictEqual(scanSource(src, "a.swift").map((f) => f.rule), ["safe-area-off"]);
  }
  // .container with no edges means all edges, the same as (.container, edges: .all).
  assert.deepStrictEqual(scanSource("VStack { }.ignoresSafeArea(.container)", "a.swift").map((f) => f.rule), ["safe-area-off"]);
  assert.deepStrictEqual(scanSource("Color.red.ignoresSafeArea(.all)", "a.swift"), []);
  // Keyboard-only and single-edge uses are legitimate.
  assert.deepStrictEqual(scanSource("VStack { }.ignoresSafeArea(.keyboard, edges: .all)", "a.swift"), []);
  assert.deepStrictEqual(scanSource("VStack { }.ignoresSafeArea(.keyboard)", "a.swift"), []);
  assert.deepStrictEqual(scanSource("VStack { }.ignoresSafeArea(.all, edges: .bottom)", "a.swift"), []);
  assert.deepStrictEqual(scanSource("VStack { }.ignoresSafeArea(edges: .top)", "a.swift"), []);
});

test("safe-area-off flags .ignoresSafeArea(edges: .vertical) and [.top, .bottom] (issue #744)", () => {
  const lines = (src) =>
    scanSource(src, "Feed.swift", { kind: "mobile" }).filter((f) => f.rule === "safe-area-off").map((f) => f.line);

  for (const src of [
    'VStack { Text("Hi") }\n  .ignoresSafeArea(edges: .vertical)\n',
    'VStack { Text("Hi") }\n  .ignoresSafeArea(.container, edges: .vertical)\n',
    'VStack { Text("Hi") }\n  .ignoresSafeArea(.container, edges: [.top, .bottom])\n',
    'VStack { Text("Hi") }\n  .ignoresSafeArea(edges: [.bottom, .top])\n',
    'VStack { Text("Hi") }\n  .edgesIgnoringSafeArea(.vertical)\n',
    'VStack { Text("Hi") }\n  .edgesIgnoringSafeArea([.top, .bottom])\n',
    'VStack { Text("Hi") }\n  .ignoresSafeArea(edges: [.vertical])\n',
    'VStack { Text("Hi") }\n  .edgesIgnoringSafeArea([.all])\n',
  ]) {
    assert.deepStrictEqual(lines(src), [2], src);
  }

  for (const src of [
    'VStack { Text("Hi") }\n  .ignoresSafeArea(edges: .horizontal)\n',
    'VStack { Text("Hi") }\n  .ignoresSafeArea(edges: [.top, .leading])\n',
    'VStack { Text("Hi") }\n  .ignoresSafeArea(.keyboard, edges: .vertical)\n',
    "Color.black\n  .ignoresSafeArea(edges: .vertical)\n",
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("safe-area-off leaves a full-screen Map or VideoPlayer alone (issue #1203)", () => {
  const lines = (src) =>
    scanSource(src, "MapScreen.swift", { kind: "mobile" }).filter((f) => f.rule === "safe-area-off").map((f) => f.line);

  for (const src of [
    "Map(position: $position)\n    .ignoresSafeArea()\n",
    "Map(coordinateRegion: $region).edgesIgnoringSafeArea(.all)\n",
    "VideoPlayer(player: player)\n    .ignoresSafeArea()\n",
    "Map(position: $position)\n    .mapStyle(.hybrid)\n    .ignoresSafeArea(.container, edges: .all)\n",
    "VideoPlayer(player: player) {\n    Overlay()\n}\n.ignoresSafeArea()\n",
    "Color.black.ignoresSafeArea()\n",
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }

  // Scrolling and stacked content under the home indicator still reports.
  for (const src of [
    "List(items) { Text($0.name) }\n    .ignoresSafeArea()\n",
    "ScrollView { Text(\"Hi\") }\n    .ignoresSafeArea()\n",
    "VStack { Text(\"Hi\") }\n    .ignoresSafeArea()\n",
    "MapLegend(items: items)\n    .ignoresSafeArea()\n",
  ]) {
    assert.deepStrictEqual(lines(src), [2], src);
  }
});

test("safe-area-off reads a background view named with a capital B (issue #1142)", () => {
  const lines = (receiver) => scanSource(`ZStack {\n  ${receiver}\n    .ignoresSafeArea()\n  Content()\n}\n`, "Home.swift", { kind: "mobile" })
    .filter((f) => f.rule === "safe-area-off").map((f) => f.line);
  // The issue's repro: a custom background type is the same full-bleed background.
  for (const receiver of ["BackgroundView()", "AppBackground()", "Theme.Background", "BackgroundView(style: .dark)", "backgroundLayer()", "Theme.background"]) {
    assert.deepStrictEqual(lines(receiver), [], receiver);
  }
  // Content still reports, and so does a container.
  assert.deepStrictEqual(lines("ContentView()"), [3]);
  assert.deepStrictEqual(scanSource("VStack {\n  Text(\"Hi\")\n}\n.ignoresSafeArea()\n", "Home.swift", { kind: "mobile" })
    .filter((f) => f.rule === "safe-area-off").map((f) => f.line), [4]);
  // On one line too.
  assert.deepStrictEqual(scanSource("BackgroundView().ignoresSafeArea()\n", "Home.swift", { kind: "mobile" })
    .filter((f) => f.rule === "safe-area-off"), []);
});

test("safe-area-off skips multi-line background receivers without hiding container views", () => {
  const lines = (src) => scanSource(src, "a.swift").filter((f) => f.rule === "safe-area-off").map((f) => f.line);
  const quiet = [
    "ZStack {\n  Color.black\n    .ignoresSafeArea()\n}\n",
    "Color.black\n  .opacity(0.8)\n  .ignoresSafeArea()\n",
    "Color.black\n  .edgesIgnoringSafeArea(.all)\n",
    "LinearGradient(\n  colors: [.black, .clear],\n  startPoint: .top,\n  endPoint: .bottom\n)\n  .ignoresSafeArea()\n",
    "VStack {\n  Text(\"Hi\")\n}\n.background(LinearGradient(colors: [.white, .gray],\n  startPoint: .center, endPoint: .bottom).ignoresSafeArea())\n",
    "VStack {\n  Text(\"Hi\")\n}\n.background {\n  backdrop\n    .ignoresSafeArea()\n}\n",
    "Image(\"hero\")\n  .resizable()\n  .scaledToFill()\n  .ignoresSafeArea()\n",
    "Rectangle()\n  .fill(.black)\n  .ignoresSafeArea()\n",
    "SwiftUI.Color.black\n  .ignoresSafeArea()\n",
    "AsyncImage(url: url)\n  .ignoresSafeArea()\n",
    "KFImage(url)\n  .resizable()\n  .ignoresSafeArea()\n",
    "Color.theme.accent\n  .ignoresSafeArea()\n",
    "Color.brand.primary\n  .opacity(0.5)\n  .ignoresSafeArea()\n",
    "heroGradient\n  .ignoresSafeArea()\n",
    "backgroundLayer()\n  .ignoresSafeArea()\n",
    "backgroundImage?.resizable()\n  .ignoresSafeArea()\n",
  ];
  for (const src of quiet) assert.deepStrictEqual(lines(src), [], src);
  // Real container views still flag, even when they contain a Color or follow a .background modifier.
  assert.deepStrictEqual(lines("VStack {\n  Color.red\n  Text(\"Content\")\n}\n.ignoresSafeArea()\n"), [5]);
  assert.deepStrictEqual(lines("VStack {\n  Text(\"Content\")\n}\n.background(Color.white)\n.ignoresSafeArea()\n"), [5]);
  assert.deepStrictEqual(lines("VStack {\n  Text(\"Content\")\n}\n.background { Color.white }\n.ignoresSafeArea()\n"), [5]);
  assert.deepStrictEqual(lines("Text(\"Hi\").foregroundStyle(Color.red).ignoresSafeArea()\n"), [1]);
  assert.deepStrictEqual(lines("ZStack {\n  Color.black\n    .ignoresSafeArea()\n  VStack {\n    Text(\"Hi\")\n  }\n  .ignoresSafeArea()\n}\n"), [7]);
});

test("safe-area-off skips a Circle, Capsule, Ellipse or RoundedRectangle background layer (issue #1091)", () => {
  const lines = (src) => scanSource(src, "Home.swift", { kind: "mobile" }).filter((f) => f.rule === "safe-area-off").map((f) => f.line);
  for (const shape of ["Circle()", "RoundedRectangle(cornerRadius: 0)", "Capsule()", "Ellipse()", "UnevenRoundedRectangle(topLeadingRadius: 0)", "Rectangle()"]) {
    assert.deepStrictEqual(lines(`ZStack {\n  ${shape}\n    .fill(.blue.opacity(0.2))\n    .ignoresSafeArea()\n  Content()\n}\n`), [], shape);
  }
  // A container that holds a shape and content still reports, and so does a control with the modifier.
  assert.deepStrictEqual(lines("VStack {\n  Circle()\n  Text(\"Content\")\n}\n.ignoresSafeArea()\n"), [5]);
  assert.deepStrictEqual(lines("ZStack {\n  Capsule()\n  Text(\"Content\")\n}\n.ignoresSafeArea()\n"), [5]);
  assert.deepStrictEqual(lines("VStack {\n  Text(\"Content\")\n}\n.ignoresSafeArea()\n"), [4]);
  assert.deepStrictEqual(lines("Text(\"Hi\").ignoresSafeArea()\n"), [1]);
});

test("safe-area-off flags a scroll view that drops automatic content insets", () => {
  const lines = (src) => scanSource(src, "FeedViewController.swift", { kind: "mobile" }).filter((f) => f.rule === "safe-area-off").map((f) => f.line);
  const UIKit = "import UIKit\n\nfinal class FeedController: UITableViewController {\n  override func viewDidLoad() {\n    super.viewDidLoad()\n    tableView.contentInsetAdjustmentBehavior = .never\n  }\n}\n";
  assert.deepStrictEqual(lines(UIKit), [6]);
  assert.deepStrictEqual(lines("scrollView.contentInsetAdjustmentBehavior = . never\n"), [1]);
  const quiet = [
    "tableView.contentInsetAdjustmentBehavior = .automatic\n",
    "tableView.contentInsetAdjustmentBehavior = .always\n",
    "tableView.contentInsetAdjustmentBehavior = .scrollContent\n",
    "if tableView.contentInsetAdjustmentBehavior == .never { }\n",
    "// tableView.contentInsetAdjustmentBehavior = .never\n",
    "let adjusted = scrollView.contentInsetAdjustmentBehavior\n",
  ];
  for (const src of quiet) assert.deepStrictEqual(lines(src), [], src);
});

test("fixed-text-size catches UIFont italic and monospaced system fonts at a fixed size (issue #459)", () => {
  const linesOf = (src) => scanSource(src, "Fonts.swift", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  const fixed = "import UIKit\nlet a = UIFont.italicSystemFont(ofSize: 15)\nlet b = UIFont.monospacedSystemFont(ofSize: 13, weight: .regular)\nlet c = UIFont.monospacedDigitSystemFont(ofSize: 13, weight: .regular)\nlet d = UIFont.systemFont(ofSize: 15)\n";
  assert.deepStrictEqual(linesOf(fixed), [2, 3, 4, 5]);
  // Quiet: a scaled font, or a file that already uses UIFontMetrics.
  assert.deepStrictEqual(linesOf("import UIKit\nlet a = UIFont.italicSystemFont(ofSize: 15)\nlet m = UIFontMetrics(forTextStyle: .body)\n"), []);
  assert.deepStrictEqual(linesOf("import UIKit\nlet a = UIFont.monospacedSystemFont(ofSize: 13, weight: .regular)\nlabel.adjustsFontForContentSizeCategory = true\n"), []);
});

test("fixed-text-size catches UIKit system fonts written with a leading dot, without UIFont (issue #792)", () => {
  const linesOf = (src) => scanSource(src, "ProfileHeader.swift", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  const fixed = "import UIKit\ntitleLabel.font = .systemFont(ofSize: 17, weight: .semibold)\nbutton.titleLabel?.font = .boldSystemFont(ofSize: 15)\nlabel.font = .italicSystemFont(ofSize: 15)\nlabel.font = .monospacedSystemFont(ofSize: 13, weight: .regular)\nlabel.font = .monospacedDigitSystemFont(ofSize: 13, weight: .regular)\n";
  assert.deepStrictEqual(linesOf(fixed), [2, 3, 4, 5, 6]);
  // Quiet: a scaled font, a file that already uses UIFontMetrics, or a macOS-only file.
  assert.deepStrictEqual(linesOf("import UIKit\nlabel.font = .preferredFont(forTextStyle: .headline)\n"), []);
  assert.deepStrictEqual(linesOf("import UIKit\ntitleLabel.font = .systemFont(ofSize: 17, weight: .semibold)\nlet m = UIFontMetrics(forTextStyle: .body)\n"), []);
  assert.deepStrictEqual(linesOf("import UIKit\ntitleLabel.font = .systemFont(ofSize: 17, weight: .semibold)\nlabel.adjustsFontForContentSizeCategory = true\n"), []);
  assert.deepStrictEqual(linesOf("import AppKit\nlabel.font = .systemFont(ofSize: 13)\n"), []);
});

test("fixed-text-size skips Swift files that build for macOS only", () => {
  const rulesOf = (src) => scanSource(src, "a.swift").filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  const text = 'Text("Hi").font(.system(size: 13))\n';
  // AppKit or Cocoa at the top level: the file cannot build for iOS.
  assert.deepStrictEqual(rulesOf("import SwiftUI\nimport AppKit\n" + text), []);
  assert.deepStrictEqual(rulesOf("import Cocoa\n" + text), []);
  assert.deepStrictEqual(rulesOf("@preconcurrency import AppKit\n" + text), []);
  assert.deepStrictEqual(rulesOf("import class AppKit.NSWorkspace\n" + text), []);
  assert.deepStrictEqual(rulesOf("import AppKit.NSView\n" + text), []);
  assert.deepStrictEqual(rulesOf("internal import AppKit\n" + text), []);
  assert.deepStrictEqual(rulesOf("#if DEBUG\n#if os(macOS)\nlet x = 1\n#endif\n#endif\nimport AppKit\n" + text), []);
  assert.deepStrictEqual(rulesOf("import AppKit\nlet f = NSFont.systemFont(ofSize: 13)\n" + text), []);
  // No AppKit, or AppKit only inside #if: the file may build for iOS.
  assert.deepStrictEqual(rulesOf("import SwiftUI\n" + text), [2]);
  assert.deepStrictEqual(rulesOf("import SwiftUI\n#if os(macOS)\nimport AppKit\n#endif\n" + text), [5]);
  assert.deepStrictEqual(rulesOf("#if canImport(AppKit)\nimport AppKit\n#else\nimport UIKit\n#endif\n" + text), [6]);
  assert.deepStrictEqual(rulesOf("import SwiftUI\n#if os(iOS)\nlet x = 1\n#elseif os(macOS)\nimport AppKit\n#endif\n" + text), [7]);
  assert.deepStrictEqual(rulesOf("#if DEBUG\n#if os(macOS)\n#endif\nimport AppKit\n#endif\n" + text), [6]);
  // UIKit anywhere: the file may build for iOS.
  assert.deepStrictEqual(rulesOf("import AppKit\nimport UIKit\n" + text), [3]);
  assert.deepStrictEqual(rulesOf("import AppKit\npublic import UIKit\n" + text), [3]);
  // A commented-out import does not count.
  assert.deepStrictEqual(rulesOf("// import AppKit\n" + text), [2]);
  // Other rules still run on macOS files.
  const other = 'Text("🚀 Launch")\nScrollView { VStack { ForEach(items) { Row($0) } } }\n';
  const expected = scanSource(other, "a.swift").map((f) => f.rule);
  assert.ok(expected.length > 0);
  assert.deepStrictEqual(scanSource("import AppKit\n" + other, "a.swift").map((f) => f.rule), expected);
});

test("commented-out code is ignored", () => {
  const src = '// <LinearGradient colors={["#7C3AED", "#EC4899"]} />\n/* Oops! Something went wrong */\n';
  assert.deepStrictEqual(scanSource(src, "a.tsx"), []);
});

test("URLs in strings do not start a comment", () => {
  const src = 'const a = "https://x.dev"; const b = "Oops";\n';
  assert.deepStrictEqual(scanSource(src, "a.ts").map((f) => f.rule), ["oops-error"]);
});

test("inline ignore comments silence a line", () => {
  const src = '// unslop-anything-ignore oops-error\nconst a = "Oops";\nconst b = "Oops"; // unslop-anything-ignore\nconst c = "Oops";\n';
  assert.deepStrictEqual(scanSource(src, "a.ts").map((f) => f.line), [4]);
});

test("a CSS block comment silences a line, since // is not a CSS comment", () => {
  const css = ".a:focus { outline: none; }\n";
  assert.deepStrictEqual(scanSource(css, "a.css").map((f) => f.rule), ["focus-removed"]);
  assert.deepStrictEqual(scanSource(`/* unslop-anything-ignore focus-removed */\n${css}`, "a.css"), []);
  assert.deepStrictEqual(scanSource(`.a:focus { outline: none; } /* unslop-anything-ignore focus-removed */\n`, "a.css"), []);
});

test("a JSX ignore comment on its own line silences the next line", () => {
  const src = "<View>\n  {/* unslop-anything-ignore clickable-div */}\n  <div onClick={go}>x</div>\n  <div onClick={go}>y</div>\n</View>\n";
  assert.deepStrictEqual(scanSource(src, "a.tsx").map((f) => `${f.rule}:${f.line}`), ["clickable-div:4"]);
  const spaced = "<View>\n  { /* unslop-anything-ignore */ }\n  <div onClick={go}>x</div>\n</View>\n";
  assert.deepStrictEqual(scanSource(spaced, "a.tsx"), []);
});

test("a template ignore comment on its own line silences the next line (issue #502)", () => {
  const cases = [
    ["{{-- unslop-anything-ignore oops-error --}}", "page.blade.php"],
    ["{# unslop-anything-ignore oops-error #}", "page.twig"],
    ["{# unslop-anything-ignore oops-error #}", "page.njk"],
    ["{{!-- unslop-anything-ignore oops-error --}}", "page.hbs"],
    ["{{! unslop-anything-ignore oops-error }}", "page.hbs"],
    ["<%# unslop-anything-ignore oops-error %>", "page.ejs"],
    ["<%# unslop-anything-ignore oops-error %>", "page.html.erb"],
    ["{% comment %} unslop-anything-ignore oops-error {% endcomment %}", "page.liquid"],
    ["{%- comment -%} unslop-anything-ignore oops-error {%- endcomment -%}", "page.liquid"],
    ["{% # unslop-anything-ignore oops-error %}", "page.liquid"],
  ];
  for (const [comment, file] of cases) {
    assert.deepStrictEqual(scanSource(`${comment}\n<p>Oops</p>\n`, file, { kind: "web" }), []);
  }
  // A bare directive silences everything on the next line, in each syntax.
  const bare = [
    ["{{-- unslop-anything-ignore --}}", "page.blade.php"],
    ["{# unslop-anything-ignore #}", "page.twig"],
    ["{{!-- unslop-anything-ignore --}}", "page.hbs"],
    ["{{! unslop-anything-ignore }}", "page.hbs"],
    ["<%# unslop-anything-ignore %>", "page.ejs"],
    ["{% comment %} unslop-anything-ignore {% endcomment %}", "page.liquid"],
    ["{% # unslop-anything-ignore %}", "page.liquid"],
  ];
  for (const [comment, file] of bare) {
    assert.deepStrictEqual(scanSource(`${comment}\n<p>Oops</p>\n`, file, { kind: "web" }), []);
  }
  // Quiet case alongside: a comment naming a different rule silences nothing.
  assert.deepStrictEqual(
    scanSource("{# unslop-anything-ignore img-no-alt #}\n<p>Oops</p>\n", "page.twig", { kind: "web" }).map((f) => `${f.rule}:${f.line}`),
    ["oops-error:2"],
  );
  // A Liquid comment followed by markup on the same line is not a comment-only line.
  assert.deepStrictEqual(
    scanSource("{% # unslop-anything-ignore oops-error %}<p>safe</p>\n<p>Oops</p>\n", "page.liquid", { kind: "web" }).map((f) => `${f.rule}:${f.line}`),
    ["oops-error:2"],
  );
});

test("an ignore comment sharing its line with code does not silence the next line (CodeRabbit #537)", () => {
  // Content after the closing delimiter means the line is not a standalone
  // comment line, in each template syntax.
  const cases = [
    ["{# unslop-anything-ignore oops-error #}<p>safe</p>", "page.twig"],
    ["{# unslop-anything-ignore #}<p>safe</p>", "page.twig"],
    ["{{!-- unslop-anything-ignore oops-error --}}<p>safe</p>", "page.hbs"],
    ["{{! unslop-anything-ignore oops-error }}<p>safe</p>", "page.hbs"],
    ["<!-- unslop-anything-ignore oops-error --><p>safe</p>", "page.html"],
    ["{{-- unslop-anything-ignore oops-error --}}<p>safe</p>", "page.blade.php"],
    ["<%# unslop-anything-ignore oops-error %><p>safe</p>", "page.ejs"],
  ];
  for (const [comment, file] of cases) {
    assert.deepStrictEqual(
      scanSource(`${comment}\n<p>Oops</p>\n`, file, { kind: "web" }).map((f) => `${f.rule}:${f.line}`),
      ["oops-error:2"],
    );
  }
  // Trailing whitespace does not break standalone-comment detection.
  assert.deepStrictEqual(scanSource("{# unslop-anything-ignore oops-error #}  \n<p>Oops</p>\n", "page.twig", { kind: "web" }), []);
  // Same for the tag-range path: a comment line with trailing code above a
  // multi-line opening tag silences nothing inside that tag.
  const tagRangeRepro = [
    "export const Hero = () => (",
    "  <section>",
    "    {/* unslop-anything-ignore slop-gradient */}<p>safe</p>",
    "    <div",
    '      className="bg-gradient-to-r from-purple-500 to-pink-500"',
    "    >",
    "      Brand hero",
    "    </div>",
    "  </section>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(tagRangeRepro, "Hero.tsx").filter((f) => f.rule === "slop-gradient").map((f) => f.line),
    [5],
  );
});

test("a bare template expression is not an ignore comment (CodeRabbit #537)", () => {
  // {{ }} is an expression, not a comment: it must not silence its line.
  assert.deepStrictEqual(
    scanSource("<p>Oops</p> {{ unslop-anything-ignore }}\n", "page.hbs", { kind: "web" }).map((f) => `${f.rule}:${f.line}`),
    ["oops-error:1"],
  );
  assert.deepStrictEqual(
    scanSource("<p>Oops</p> {{ unslop-anything-ignore }}\n", "page.twig", { kind: "web" }).map((f) => `${f.rule}:${f.line}`),
    ["oops-error:1"],
  );
  // A closed comment earlier on the line does not lend it comment context.
  assert.deepStrictEqual(
    scanSource("<p>Oops</p> {{! done }} {{ unslop-anything-ignore }}\n", "page.hbs", { kind: "web" }).map((f) => `${f.rule}:${f.line}`),
    ["oops-error:1"],
  );
  // Real Handlebars comments still silence their own line.
  assert.deepStrictEqual(scanSource("<p>Oops</p> {{! unslop-anything-ignore }}\n", "page.hbs", { kind: "web" }), []);
  assert.deepStrictEqual(scanSource("<p>Oops</p> {{!-- unslop-anything-ignore --}}\n", "page.hbs", { kind: "web" }), []);
  // A bare directive after an interpolation example inside a long
  // Handlebars comment is still inside that comment (CodeRabbit #537).
  assert.deepStrictEqual(scanSource("<p>Oops</p> {{!-- e.g. {{name}} unslop-anything-ignore --}}\n", "page.hbs", { kind: "web" }), []);
  assert.deepStrictEqual(scanSource("{{!-- e.g. {{name}} unslop-anything-ignore --}}\n<p>Oops</p>\n", "page.hbs", { kind: "web" }), []);
});

test("an ignore comment above a multi-line opening tag silences all lines in that opening tag only", () => {
  const jsxRepro = [
    "export const Hero = () => (",
    "  <section>",
    "    {/* unslop-anything-ignore slop-gradient */}",
    "    <div",
    '      onClick={() => handle("a > b")}',
    '      className="bg-gradient-to-r from-purple-500 to-pink-500"',
    "    >",
    "      Brand hero",
    "    </div>",
    "  </section>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(scanSource(jsxRepro, "Hero.tsx").filter((f) => f.rule === "slop-gradient"), []);

  const parentSectionComment = [
    "export const Hero = () => (",
    "  <>",
    "    {/* unslop-anything-ignore slop-gradient */}",
    "    <section>",
    "      <div",
    '        className="bg-gradient-to-r from-purple-500 to-pink-500"',
    "      >",
    "        Brand hero",
    "      </div>",
    "    </section>",
    "  </>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(parentSectionComment, "Hero.tsx").filter((f) => f.rule === "slop-gradient").map((f) => f.line),
    [6],
  );

  const vueHtmlRepro = [
    "<template>",
    "  <!-- unslop-anything-ignore slop-gradient -->",
    "  <div",
    '    class="bg-gradient-to-r from-purple-500 to-pink-500"',
    "  >",
    "    Brand hero",
    "  </div>",
    "</template>",
  ].join("\n");
  assert.deepStrictEqual(scanSource(vueHtmlRepro, "Hero.vue").filter((f) => f.rule === "slop-gradient"), []);

  const wrongRuleRepro = [
    "{/* unslop-anything-ignore img-no-alt */}",
    "<div",
    '  className="bg-gradient-to-r from-purple-500 to-pink-500"',
    ">Hero</div>",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(wrongRuleRepro, "Hero.tsx").filter((f) => f.rule === "slop-gradient").map((f) => f.line),
    [3],
  );

  const genericTsxRepro = [
    "{/* unslop-anything-ignore slop-gradient */}",
    "<Panel<Props, (x: string) => boolean>",
    '  className="bg-gradient-to-r from-purple-500 to-pink-500"',
    "/>",
  ].join("\n");
  assert.deepStrictEqual(scanSource(genericTsxRepro, "Hero.tsx").filter((f) => f.rule === "slop-gradient"), []);

  const childTerminatorRepro = [
    "{/* unslop-anything-ignore vague-button */}",
    "<button",
    '  type="button"',
    ">Submit</button>",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(childTerminatorRepro, "Hero.tsx").filter((f) => f.rule === "vague-button").map((f) => f.line),
    [4],
  );

  const labelAttrRepro = [
    "{/* unslop-anything-ignore vague-button */}",
    "<ActionButton",
    '  type="button"',
    '  label="Submit"',
    "/>",
  ].join("\n");
  assert.deepStrictEqual(scanSource(labelAttrRepro, "Hero.tsx").filter((f) => f.rule === "vague-button"), []);
});

test("oops-error ignores log calls and thrown errors", () => {
  // Issue #70: none of these strings reach the user.
  assert.deepStrictEqual(scanSource('console.error("Something went wrong", err);\nthrow new Error("Oops");\n', "a.ts"), []);
  assert.deepStrictEqual(scanSource('Log.e(TAG, "Something went wrong")\n', "a.kt"), []);
  assert.deepStrictEqual(scanSource('logger.warn("Something went wrong");\n', "a.ts"), []);
  assert.deepStrictEqual(scanSource('print("Oops")\n', "a.swift"), []);
  assert.deepStrictEqual(scanSource('debugPrint("Oops")\n', "a.dart"), []);
  // Real UI text still flags.
  assert.deepStrictEqual(scanSource('const msg = "Oops, something went wrong";\n', "a.ts").map((f) => f.rule), ["oops-error"]);
});

test("oops-error and emoji-icon leave logging helpers alone", () => {
  const rules = (src, file = "a.ts") => scanSource(src, file).map((f) => f.rule);
  assert.deepStrictEqual(rules("logError('An error occurred while saving the config', error);\n"), []);
  assert.deepStrictEqual(rules("logWarning('Something went wrong', e);\n"), []);
  assert.deepStrictEqual(rules("logInfo('\u{1F3AF} Top optimization targets');\n"), []);
  assert.deepStrictEqual(rules("this.logService.error('An error occurred', err);\n"), []);
  assert.deepStrictEqual(rules('DDLogError("Something went wrong: \\(error)")\n', "a.swift"), []);
  assert.deepStrictEqual(rules("showError('Something went wrong');\n"), ["oops-error"]);
  assert.deepStrictEqual(rules("catalogError('Something went wrong');\n"), ["oops-error"]);
  assert.deepStrictEqual(rules("this.dialogService.open({ title: 'Something went wrong' });\n"), ["oops-error"]);
  assert.deepStrictEqual(rules("$logError('Something went wrong');\n"), ["oops-error"]);
  assert.deepStrictEqual(rules("this.appLogService.error('Something went wrong');\n"), []);
  assert.deepStrictEqual(rules("toast('\u{1F3AF} Top optimization targets');\n"), ["emoji-icon"]);
});

test("oops-error reads one adverb between went or gone and wrong (issue #1188)", () => {
  const lines = (src) => scanSource(src, "Error.tsx", { kind: "web" }).filter((f) => f.rule === "oops-error").map((f) => f.line);
  for (const adverb of ["terribly", "horribly", "seriously", "very", "badly", "really"]) {
    assert.deepStrictEqual(lines(`<p>Something went ${adverb} wrong.</p>\n`), [1], adverb);
    assert.deepStrictEqual(lines(`<p>Something has gone ${adverb} wrong</p>\n`), [1], adverb);
    assert.deepStrictEqual(lines(`<p>Something's gone ${adverb} wrong!</p>\n`), [1], adverb);
  }
  // A line that names a cause and a next step stays quiet, with or without the adverb.
  assert.deepStrictEqual(lines("<p>Something went terribly wrong. Check your connection and try again.</p>\n"), []);
  // Two words in between are not this dead end.
  assert.deepStrictEqual(lines("<p>Something went in the wrong direction</p>\n"), []);
});

test("oops-error and welcome-back read Portuguese and Italian", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<p>Algo deu errado</p>\n"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor("<p>Qualcosa è andato storto</p>\n"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor("<p>Bem-vindo de volta, Ana</p>\n"), ["welcome-back"]);
  assert.deepStrictEqual(rulesFor("<p>Bentornato, Ana</p>\n"), ["welcome-back"]);
  // The English and Spanish forms keep their behaviour.
  assert.deepStrictEqual(rulesFor("<p>Something went wrong</p>\n"), ["oops-error"]);
});

test("oops-error reads the non-English dead ends", () => {
  const rulesFor = (src) => scanSource(src, "Error.tsx").map((f) => f.rule);
  for (const line of ["Algo salió mal", "Se ha producido un error", "Etwas ist schiefgelaufen", "Ein Fehler ist aufgetreten", "Une erreur est survenue"]) {
    assert.deepStrictEqual(rulesFor(`<p>${line}</p>\n`), ["oops-error"], line);
  }
  // A sentence that also says what to do is not a dead end.
  assert.deepStrictEqual(rulesFor("<p>Algo salió mal. Revisa tu conexión.</p>\n"), []);
  // Chinese and Japanese spell the same dead end without a word boundary at all.
  assert.deepStrictEqual(rulesFor("<p>出错了</p>\n"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor("<p>エラーが発生しました</p>\n"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor("<p>出错了，请重试</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Quelque chose s'est mal passé.</p>\n"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor("<p>自动备份，永不出错</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<label>发生错误时通知我</label>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Etwas ist schiefgelaufen. Bitte lade die Seite neu.</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>エラーが発生しました。接続を確認してください</p>\n"), []);
  // Dutch, Polish, Turkish and Russian (issue #1437)
  for(const line of ["Er is iets misgegaan.", "Coś poszło nie tak.", "Bir şeyler ters gitti.", "Что-то пошло не так."]) {
    assert.deepStrictEqual(rulesFor(`<p>${line}</p>\n`), ["oops-error"], line);
  }

  for(const line of ["Er is iets misgegaan. Probeer het opnieuw.", "Coś poszło nie tak. Spróbuj ponownie.", "Bir şeyler ters gitti. Lütfen tekrar deneyin.", "Что-то пошло не так. Попробуйте снова."]) {
    assert.deepStrictEqual(rulesFor(`<p>${line}</p>\n`), [], line);
  }
});

test("oops-error reads a dead-end problem line in a UI string only", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<p>There was a problem.</p>\n"), ["oops-error"]);
  // The same dead end with "error" instead of "problem" (issue #822).
  assert.deepStrictEqual(rulesFor("<p>There was an error.</p>\n"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor("<p>There has been an error.</p>\n"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor("<Text>Something odd happened</Text>\n"), ["oops-error"]);
  // The same words in a sentence, and a line that says what to do next, stay quiet.
  assert.deepStrictEqual(rulesFor("<p>If there was a problem with the upload, we log it.</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>There was a problem. Check your connection.</p>\n"), []);
});

test("oops-error and welcome-back read Flutter .arb, iOS .strings and .xcstrings (#1158)", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('{"errorTitle": "Oops! Something went wrong."}\n', "lib/l10n/app_en.arb"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor('"error.title" = "Oops! Something went wrong.";\n', "en.lproj/Localizable.strings"), ["oops-error"]);
  assert.deepStrictEqual(
    rulesFor('{"error.title": {"stringUnit": {"state": "translated", "value": "Oops! Something went wrong."}}}\n', "Localizable.xcstrings"),
    ["oops-error"],
  );
  // A line that says what to do next stays quiet, and the three files are not code.
  assert.deepStrictEqual(rulesFor('{"errorTitle": "Oops! Check your connection and retry."}\n', "lib/l10n/app_en.arb"), []);
  assert.deepStrictEqual(rulesFor('"welcome" = "Welcome back, {name}!";\n', "en.lproj/Localizable.strings"), ["welcome-back"]);
  // A resource holds copy, not code, so the code rules of its stack stay quiet on it.
  assert.deepStrictEqual(rulesFor('{"launch": "Launch"}\n', "lib/l10n/app_en.arb"), []);
  assert.deepStrictEqual(rulesFor('"Card" = "Card";\n', "en.lproj/Localizable.strings"), []);
  assert.deepStrictEqual(rulesFor('{"card": {"stringUnit": {"value": "Card"}}}\n', "Localizable.xcstrings"), []);
  // Metadata beside the copy is a note for translators, not a user-facing string.
  assert.deepStrictEqual(rulesFor('{"errorTitle": "Try again",\n "@title": {"description": "Oops! Something went wrong."}}\n', "lib/l10n/app_en.arb"), []);
  assert.deepStrictEqual(
    rulesFor('{"error.title": {"comment": "Oops! Something went wrong.", "stringUnit": {"value": "Try again"}}}\n', "Localizable.xcstrings"),
    [],
  );
});

test("no rule reads a translator note in an .arb or .xcstrings file as copy", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "mobile" }).map((f) => f.rule);
  for(const note of ["Seamlessly unlock the power of your data", "Trusted by 10,000+ teams", "Shown under John Doe avatar"]) {
    assert.deepStrictEqual(rulesFor(`{"hero": "Ship faster",\n "@hero": {"description": "${note}"}}\n`, "lib/l10n/app_en.arb"), [], note);
    assert.deepStrictEqual(rulesFor(`{"strings": {"hero": {"comment": "${note}", "localizations": {}}}}\n`, "Localizable.xcstrings"), [], note);
  }

  // The copy itself still reports
  assert.deepStrictEqual(rulesFor('{"hero": "Seamlessly unlock the power of your data"}\n', "lib/l10n/app_en.arb"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor('{"proof": "Trusted by 10,000+ teams"}\n', "lib/l10n/app_en.arb"), ["unverified-claim"]);
});

test("no rule reads MediaWiki's qqq message documentation as copy", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "mobile" }).map((f) => f.rule);
  const note = '"reading-list-unable-to-create" = "Informs the user that an error occurred while creating their reading list.";\n';
  assert.deepStrictEqual(rulesFor(note, "Wikipedia/Localizations/qqq.lproj/Localizable.strings"), []);
  assert.deepStrictEqual(rulesFor(note, "qqq.lproj/Localizable.strings"), []);
  assert.deepStrictEqual(rulesFor(note, "Wikipedia/Localizations/en.lproj/Localizable.strings"), ["oops-error"]);
  assert.deepStrictEqual(rulesFor(note, "Wikipedia/Localizations/xqqq.lproj/Localizable.strings"), ["oops-error"]);
});

test("emoji-icon reads Flutter .arb, iOS .strings and .xcstrings", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('{"tagline": "\u{1F680} Fast deploys"}\n', "lib/l10n/app_en.arb"), ["emoji-icon"]);
  assert.deepStrictEqual(rulesFor('"tagline" = "\u{1F680} Fast deploys";\n', "en.lproj/Localizable.strings"), ["emoji-icon"]);
  assert.deepStrictEqual(
    rulesFor('{"tagline": {"stringUnit": {"state": "translated", "value": "\u{1F680} Fast deploys"}}}\n', "Localizable.xcstrings"),
    ["emoji-icon"],
  );

  // A lone emoji, a comment and a note for translators stay quiet
  assert.deepStrictEqual(rulesFor('"reaction" = "\u{1F680}";\n', "en.lproj/Localizable.strings"), []);
  assert.deepStrictEqual(rulesFor('/* \u{1F680} hero */\n"tagline" = "Fast deploys";\n', "en.lproj/Localizable.strings"), []);
  assert.deepStrictEqual(rulesFor('{"tagline": "Fast deploys",\n "@tagline": {"description": "\u{1F680} hero line"}}\n', "lib/l10n/app_en.arb"), []);
  assert.deepStrictEqual(
    rulesFor('{"tagline": {"comment": "\u{1F680} hero line", "stringUnit": {"value": "Fast deploys"}}}\n', "Localizable.xcstrings"),
    [],
  );
});

test("oops-error ignores Kotlin throw and Timber logs (issue #457)", () => {
  assert.deepStrictEqual(scanSource('throw IllegalStateException("Something went wrong")\n', "Main.kt"), []);
  assert.deepStrictEqual(scanSource('Timber.e("Something went wrong")\n', "Main.kt"), []);
  // Visible UI text still flags.
  assert.deepStrictEqual(scanSource('Text("Something went wrong")\n', "Main.kt").map((f) => f.rule), ["oops-error"]);
});

test("oops-error skips error constructor messages (issue #473)", () => {
  const src = [
    'const load = () => Promise.reject(new Error("An unexpected error occurred"));',
    'const parse = () => new ParseError(',
    '  "An unexpected error occurred",',
    ');',
    'onFailure(new Error("An unexpected error occurred"));',
    'const notice = <p>An unexpected error occurred</p>;',
    'const err = new Error("failed"); const fallback = <p>Oops!</p>;',
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(src, "ErrorState.tsx").filter((f) => f.rule === "oops-error").map((f) => f.line),
    [6, 7],
  );
});

test("oops-error tracks split constructor keywords and ignores constructor text in strings (issue #473)", () => {
  const src = [
    'const rejected = new',
    '  Error("An unexpected error occurred");',
    'const err = new Error("Avoid new Error("); const fallback = <p>Oops!</p>;',
    `const detail = new Error("${"x".repeat(4100)} An unexpected error occurred");`,
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(src, "ErrorState.tsx").filter((f) => f.rule === "oops-error").map((f) => f.line),
    [3],
  );
});

test("oops-error flags Whoops but not loops or hoops", () => {
  // Issue #129: the issue's repro, both lines reported.
  const src = 'export function A() {\n  return <p>Oops! We could not load your orders.</p>;\n}\nexport function B() {\n  return <p>Whoops! We could not load your orders.</p>;\n}\n';
  assert.deepStrictEqual(
    scanSource(src, "ErrorState.tsx").filter((f) => f.rule === "oops-error").map((f) => f.line),
    [2, 5],
  );
  // Words that only contain the letters stay quiet.
  assert.deepStrictEqual(scanSource('const a = "loops"; const b = "hoops";\n', "a.ts"), []);
  assert.deepStrictEqual(scanSource('const a = "whoopsie";\n', "a.ts"), []);
});
test("oops-error skips oops in a path, file name, class name or selector (issue #1107)", () => {
  const oops = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "oops-error").map((f) => f.line);
  assert.deepStrictEqual(oops('<img src="/images/oops.svg" alt="A broken robot" />\n', "NotFound.tsx"), []);
  assert.deepStrictEqual(oops('import oopsArt from "./assets/oops.png";\n', "NotFound.tsx"), []);
  assert.deepStrictEqual(oops('<template>\n  <section class="oops-page">\n    <h1>Page not found</h1>\n  </section>\n</template>\n', "NotFound.vue"), []);
  assert.deepStrictEqual(oops(".oops-page { display: grid; }\n", "error.css"), []);
  assert.deepStrictEqual(oops('<a href="/help/whoops">Help</a>\n', "Footer.tsx"), []);
  // Shown text still reports.
  assert.deepStrictEqual(oops("<h1>Oops!</h1>\n<p>Oops, page not found.</p>\n", "NotFound.tsx"), [1, 2]);
  assert.deepStrictEqual(oops('const title = "Oops.";\n', "copy.ts"), [1]);
  // A capital after the dot starts the next sentence, not a file extension.
  assert.deepStrictEqual(oops("<p>Oops.Something broke.</p>\n", "NotFound.tsx"), [1]);
});
test("oops-error flags 'Oh no', 'Uh-oh' and 'An unexpected error occurred' (issue #404)", () => {
    // Issue #404: the issue's repro, all four lines reported.
    const src = "export const A = () => (\n  <>\n    <p>Oh no! That didn't work.</p>\n    <p>Uh-oh, that didn't work.</p>\n    <p>An unexpected error occurred.</p>\n    <p>An error occurred. Please try again.</p>\n  </>\n);\n";
    assert.deepStrictEqual(
          scanSource(src, "ErrorState.tsx").filter((f) => f.rule === "oops-error").map((f) => f.line),
          [3, 4, 5, 6],
        );
    // A thrown error with the same words stays quiet.
    assert.deepStrictEqual(scanSource('throw new Error("An unexpected error occurred");\n', "a.ts"), []);
});

test("oops-error flags 'Something has gone wrong' and 'Something\\'s gone wrong' (issue #822)", () => {
  const src = [
    "export const A = () => <p>Something has gone wrong.</p>;",
    "export const B = () => <p>Something's gone wrong.</p>;",
    "export const C = () => <p>Something\u2019s gone wrong.</p>;",
    "export const D = () => <p>Something went wrong.</p>;",
    "export const E = () => <p>There's been an error.</p>;",
    "export const F = () => <p>There has been a problem.</p>;",
    "",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(src, "ErrorState.tsx").filter((f) => f.rule === "oops-error").map((f) => f.line),
    [1, 2, 3, 4, 5, 6],
  );
  // Existing carve-outs apply to the new variants too.
  assert.deepStrictEqual(
    scanSource(
      "<p>Something has gone wrong with your connection. Check your network.</p>\n" +
        "<p>Something's gone wrong with your connection. Check your network.</p>\n",
      "ErrorState.tsx",
    ).filter((f) => f.rule === "oops-error"),
    [],
  );
  assert.deepStrictEqual(scanSource('console.error("Something has gone wrong");\n', "a.ts"), []);
});


test("oops-error skips messages that give a cause or a next step (issue #536)", () => {
  const oops = (src, file) => scanSource(src, file).filter((f) => f.rule === "oops-error").map((f) => f.line);
  assert.deepStrictEqual(oops("<p>Something went wrong. Check your connection and try again.</p>\n", "page.html"), []);
  assert.deepStrictEqual(
    oops("<p>Something went wrong on the server, so this save may not have landed. Your changes are still on this page.</p>\n", "page.blade.php"),
    [],
  );
  assert.deepStrictEqual(oops("<p>\n  Something went wrong.\n  Contact support if it keeps happening.\n</p>\n", "page.html"), []);
  assert.deepStrictEqual(oops("{{ __('Oops, we couldn't reach the server. Reload the page.') }}\n", "page.blade.php"), []);
  assert.deepStrictEqual(oops('Text("Something went wrong. Check your connection and try again.")\n', "ErrorView.swift"), []);
  assert.deepStrictEqual(oops("<p>Oops! Something went wrong.</p>\n", "page.html"), [1]);
  assert.deepStrictEqual(oops("<p>Oops! Something went wrong. Please try again.</p>\n", "page.html"), [1]);
  assert.deepStrictEqual(oops('Text("Something went wrong")\n', "ErrorView.swift"), [1]);
  assert.deepStrictEqual(oops("<p>Oops! Something went wrong.</p>\n<p>Check out our new plans.</p>\n", "page.html"), [1]);
  assert.deepStrictEqual(oops('const title = "Oops!"; const hint = "Check your connection.";\n', "a.ts"), [1]);
});

test("oops-error flags visible copy after a log call on the same line", () => {
  // CodeRabbit on #131: the old guard skipped every match after a log call
  // earlier on the line, so visible copy after the call went unflagged.
  assert.deepStrictEqual(
    scanSource('console.error(err); return <p>Whoops!</p>;\n', "a.tsx").map((f) => f.line),
    [1],
  );
  assert.deepStrictEqual(
    scanSource('console.error("Something went wrong"); return <p>Oops!</p>;\n', "a.tsx").map((f) => f.line),
    [1],
  );
  assert.deepStrictEqual(
    scanSource('throw new Error("x"); return <p>Oops</p>;\n', "a.tsx").map((f) => f.line),
    [1],
  );
  // A match still inside the call stays quiet, even with a paren in the message.
  assert.deepStrictEqual(scanSource('console.error("a)b", "Oops");\n', "a.ts"), []);
  assert.deepStrictEqual(scanSource('console.log("a"); console.error("Oops");\n', "a.ts"), []);
});

test("buzzword-copy skips package names and identifiers, not copy", () => {
  // Issue #140: the Unleash feature-flag SDK is a package, not marketing filler.
  const buzz = (src, file) => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const checkout = 'import { useFlag } from "@unleash/proxy-client-react";\n\nexport function Checkout() {\n  const enabled = useFlag("new-checkout");\n  return <p>{enabled ? "New" : "Old"}</p>;\n}\n';
  assert.deepStrictEqual(buzz(checkout, "Checkout.tsx"), []);
  // Imports, export ... from and require
  assert.deepStrictEqual(buzz('export { useFlag } from "@unleash/proxy-client-react";\n', "flags.ts"), []);
  assert.deepStrictEqual(buzz('const { UnleashClient } = require("unleash-client");\n', "flags.js"), []);
  assert.deepStrictEqual(buzz('import Unleash from "unleash-client";\n', "flags.ts"), []);
  assert.deepStrictEqual(buzz('import {\n  Unleash,\n  useFlag,\n} from "@unleash/proxy-client-react";\n', "flags.ts"), []);
  assert.deepStrictEqual(buzz('import { useFlag } from\n  "@unleash/proxy-client-react";\n', "flags.ts"), []);
  assert.deepStrictEqual(buzz('const sdk = require(\n  "unleash-client");\n<h1>Unleash your team</h1>\n', "flags.ts"), [3]);
  assert.deepStrictEqual(buzz('const m = await import(\n  "@unleash/proxy-client-react");\n<h1>Unleash your team</h1>\n', "flags.ts"), [3]);
  assert.deepStrictEqual(buzz('import "unleash-client";\n<h1>Unleash your team</h1>\n', "flags.ts"), [2]);
  assert.deepStrictEqual(buzz('import "unleash-client"; const title = "Unleash your team";\n', "flags.ts"), [1]);
  // Identifiers
  assert.deepStrictEqual(buzz('const unleash = new UnleashClient({ url });\nif (unleash.isEnabled("x")) start();\n', "flags.ts"), []);
  assert.deepStrictEqual(buzz("const client = new Unleash({ url });\n", "flags.ts"), []);
  assert.deepStrictEqual(buzz("const { unleash } = useApp();\nconst cfg = { unleash: { url }, other: 1 };\n", "flags.ts"), []);
  assert.deepStrictEqual(buzz("const { client, unleash } = useApp();\n", "flags.ts"), []);
  assert.deepStrictEqual(buzz("const { client, unleash, other } = useApp();\n", "flags.ts"), []);
  // Copy is still flagged, also next to an import or after a multi-line import clause.
  assert.deepStrictEqual(buzz("<h1>Unleash your creativity</h1>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz('const title = "Unleash your team";\n', "copy.ts"), [1]);
  assert.deepStrictEqual(buzz("<p>Time to unleash. Start now.</p>\n", "Cta.tsx"), [1]);
  assert.deepStrictEqual(buzz('import { useFlag } from "sdk"; const title = "Unleash your team";\n', "copy.ts"), [1]);
  assert.deepStrictEqual(buzz('import type {\n  Unleash,\n} from "unleash-client";\n<h1>Unleash your team</h1>\n', "Hero.tsx"), [4]);
  assert.deepStrictEqual(buzz("<h2>Fast.Secure.Seamless.Simple.</h2>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz("<h1>Dream, unleash, create.</h1>\n", "Hero.tsx"), [1]);
  // `from` in copy is not an import.
  assert.deepStrictEqual(buzz('<p>Choose from "seamless integrations"</p>\n', "Cta.tsx"), [1]);
  assert.deepStrictEqual(buzz('<p>Choose from\n"seamless integrations"</p>\n', "Cta.tsx"), [2]);
  assert.deepStrictEqual(buzz('import x from "y";\n<h1>Unleash your team</h1>\n', "Hero.tsx"), [2]);
});

test("buzzword-copy flags class and superlative filler", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<p>Best-in-class analytics</p>\n"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor("<p>World-class support</p>\n"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor("<p>State-of-the-art models</p>\n"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor("<p>Future-proof your stack</p>\n"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor("<p>Industry-leading performance</p>\n"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor("<p>An unparalleled experience</p>\n"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor("<h2>The Revolutionary War</h2>\n"), []);
  // The marketing adjective reports next to a product word, and the historical event stays quiet.
  assert.deepStrictEqual(rulesFor("<p>Revolutionary platform</p>\n"), ["buzzword-copy"]);
  assert.deepStrictEqual(rulesFor("<p>a revolutionary approach</p>\n"), ["buzzword-copy"]);
  // A class value is an identifier, not copy, even with a space in it.
  assert.deepStrictEqual(rulesFor('<div class="revolutionary platform">x</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="revolutionary platform">x</div>\n'), []);
  // A variable named className still holds copy (#1270 review).
  assert.deepStrictEqual(rulesFor('const className = "revolutionary platform";\n'), ["buzzword-copy"]);
  // A technical phrase is not marketing filler.
  assert.deepStrictEqual(rulesFor("<p>The unmatched brace closes the block</p>\n"), []);
  // An identifier that happens to start with a phrase stays quiet.
  assert.deepStrictEqual(rulesFor("<code>state-of-the-art.md</code>\n"), []);
});

test("buzzword-copy flags common filler from issue #405", () => {
  // Issue #405: the eight repro lines from Hero.tsx each report buzzword-copy.
  const buzz = (src, file) => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const hero = [
    "<p>Built with cutting-edge technology</p>",
    "<p>Streamline your workflow</p>",
    "<p>Harness the power of AI</p>",
    "<p>In today's fast-paced world</p>",
    "<p>Say goodbye to spreadsheets</p>",
    "<p>Your all-in-one platform</p>",
    "<p>Boost your productivity</p>",
    "<p>Transform the way you work</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(hero, "Hero.tsx"), [1, 2, 3, 4, 5, 6, 7, 8]);
  // The space variants of the hyphenated phrases flag too.
  assert.deepStrictEqual(buzz("<p>Built with cutting edge technology</p>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz("<p>In today's fast paced world</p>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz("<p>Your all in one platform</p>\n", "Hero.tsx"), [1]);
  // Quiet cases: `streamline` alone can be a function name, and `allInOne`
  // is a camelCase identifier, not the hyphenated adjective.
  assert.deepStrictEqual(buzz("function streamline(items) {}\n", "a.ts"), []);
  assert.deepStrictEqual(buzz("const allInOne = true;\n", "a.ts"), []);
});

test("buzzword-copy flags game-changing and game-changers (issue #717)", () => {
  const buzz = (src, file) => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const hero = [
    "<p>A game-changing way to plan your week.</p>",
    "<p>A Game Changing app for teams.</p>",
    "<p>Gamechanging sync.</p>",
    "<p>Built by game-changers.</p>",
    "<p>Made for game changers.</p>",
    "<p>A game changer for small teams.</p>",
    "<p>A game-changer.</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(hero, "Hero.tsx"), [1, 2, 3, 4, 5, 6, 7]);
  // Identifiers stay quiet, as in #656.
  assert.deepStrictEqual(buzz([
    '<a href="/blog/game-changing-ideas">Read the post</a>',
    '<div className="game-changing-banner">New</div>',
    "const gameChangingFeature = true;",
    "<p>Gamechangers</p>",
  ].join("\n") + "\n", "Hero.tsx"), []);
});

test("buzzword-copy flags next-gen and next-generation (issue #1425)", () => {
  const buzz = (src) => scanSource(src, "Hero.tsx").filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const hero = [
    "<p>The next-generation platform for your team.</p>",
    "<p>Next-gen analytics for modern apps.</p>",
    "<p>The next generation platform.</p>",
    "<p>A cutting-edge platform for your team.</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(hero), [1, 2, 3, 4]);

  // A plain noun phrase and identifiers stay quiet
  for(const src of [
    "<p>Teaching the next generation of students.</p>\n",
    "const nextGenId = 1;\n",
    '<div className="next-gen-banner">New</div>\n',
  ]) {
    assert.deepStrictEqual(buzz(src), [], src);
  }
});

test("buzzword-copy flags every form of unleash and elevate your (issue #785)", () => {
  const buzz = (src, file = "Hero.tsx") => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const hero = [
    "<h1>Unleashing creativity</h1>",
    "<p>Your ideas, unleashed.</p>",
    "<p>It unleashes your team.</p>",
    "<p>Elevating your morning routine</p>",
    "<p>It elevates your brand.</p>",
    "<p>We elevated your game.</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(hero), [1, 2, 3, 4, 5, 6]);
  // The base forms keep working.
  assert.deepStrictEqual(buzz("<h1>Unleash your creativity</h1>\n<p>Elevate your workflow</p>\n"), [1, 2]);
  // Words that only share the prefix stay quiet.
  assert.deepStrictEqual(buzz("<p>Take the elevator to floor 3.</p>\n<p>Elevation: 300 m</p>\n"), []);
  // The new forms used as code stay quiet, like unleash does.
  assert.deepStrictEqual(buzz("const unleashed = true;\nlet unleashing = false;\n", "flags.ts"), []);
  assert.deepStrictEqual(buzz("const { unleashed } = state;\nconst cfg = { unleashing: true };\n", "flags.ts"), []);
});

test("buzzword-copy flags every form of harness, streamline, transform and boost in their phrases (issue #821)", () => {
  const buzz = (src, file = "Hero.tsx") => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const hero = [
    "<p>Harnessing the power of data for your team</p>",
    "<p>It harnesses the power of AI.</p>",
    "<p>We harnessed the power of the cloud.</p>",
    "<p>Streamlines your onboarding</p>",
    "<p>We streamlined your billing.</p>",
    "<p>Streamlining your workflow</p>",
    "<p>Transforms the way you work</p>",
    "<p>It transformed the way you shop.</p>",
    "<p>Transforming the way you plan</p>",
    "<p>Boosting your productivity every day</p>",
    "<p>It boosts your productivity.</p>",
    "<p>We boosted your productivity.</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(hero), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  // The base forms keep working.
  assert.deepStrictEqual(
    buzz("<p>Harness the power of data</p>\n<p>Streamline your onboarding</p>\n<p>Transform the way you work</p>\n<p>Boost your productivity</p>\n"),
    [1, 2, 3, 4],
  );
  // Near misses stay quiet.
  assert.deepStrictEqual(buzz("<p>A streamlined checkout</p>\n<p>We transformed the data</p>\n<p>Harnessing solar power</p>\n"), []);
});

test("buzzword-copy flags unlock the power of in every form (issue #1106)", () => {
  const buzz = (src, file = "Hero.tsx") => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const hero = [
    "<p>Unlock the power of AI</p>",
    "<p>Unlock the full power of your data</p>",
    "<p>Unlocking the power of your team</p>",
    "<p>It unlocks the power of the cloud.</p>",
    "<p>We unlocked the power of search.</p>",
    "<p>Unlocking your full potential</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(hero), [1, 2, 3, 4, 5, 6]);
  // The existing phrases keep working.
  assert.deepStrictEqual(buzz("<p>Unlock your full potential</p>\n<p>Harness the power of AI</p>\n"), [1, 2]);
  // An ordinary unlock, and the power button, stay quiet.
  assert.deepStrictEqual(buzz("<p>Unlock the door with your phone</p>\n<p>Unlock the power button</p>\n<p>Unlocking the powerful features</p>\n"), []);
  // JSX that wraps the phrase across source lines still renders it, and still reports.
  assert.deepStrictEqual(buzz("<h1>\n  Unlock the\n  power of AI\n</h1>\n"), [2]);
  assert.deepStrictEqual(buzz("<h1>\n  Unlock the\n  power button\n</h1>\n"), []);
});

test("buzzword-copy skips all-in-one inside identifiers, not copy (issue #475)", () => {
  // Issue #475: all-in-one in a URL slug, a class name, an i18n key or a CSS
  // selector is an identifier, never copy shown to a user.
  const buzz = (src, file) => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const page = [
    '<a href="/products/all-in-one">Bundle</a>',
    '<div class="all-in-one-card">x</div>',
    '<p>{{ t("pricing.all-in-one") }}</p>',
    "<p>Everything you need, all in one place.</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(page, "page.html"), [4]);
  assert.deepStrictEqual(buzz(".all-in-one-card { padding: 8px; }\n", "page.css"), []);
  assert.deepStrictEqual(buzz('export const C = () => <div className="all-in-one-card">x</div>;\n', "c.tsx"), []);
  // Near misses: the phrase as copy still fires.
  assert.deepStrictEqual(buzz("<p>The all-in-one workspace for your team</p>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz("<p>Your all in one platform</p>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz("<p>One app. All-in-one.</p>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz("<p>Notes, tasks and chat, all-in-one. Free.</p>\n", "Hero.tsx"), [1]);
});

test("buzzword-copy skips all-in-one naming a category of products (issue #536)", () => {
  const buzz = (src, file) => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  assert.deepStrictEqual(buzz([
    "<p>Unlike all-in-one apps, it only does invoices.</p>",
    "<p>Most all in one tools hide export behind a plan.</p>",
    "<td>All-in-one suites</td>",
    "<p>Compared with all-in-one platforms</p>",
  ].join("\n") + "\n", "compare.blade.php"), []);
  assert.deepStrictEqual(buzz([
    "<p>The all-in-one app for your team</p>",
    "<p>Your all-in-one platform</p>",
    "<p>All-in-one. Apps, notes and chat.</p>",
    "<p>All-in-one solutions for growing teams</p>",
  ].join("\n") + "\n", "Hero.tsx"), [1, 2, 3, 4]);
});

test("buzzword-copy skips space-less phrases inside identifiers, not copy (issue #656)", () => {
  // Issue #656: the #475 identifier check applies to every phrase without a space,
  // not only to all-in-one: a file path, a URL slug, a class name or a CSS selector.
  const buzz = (src, file) => scanSource(src, file).filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  const quiet = [
    '<img src="/images/seamless-pattern.png" alt="" />',
    '.hero { background-image: url("/img/seamless-bg.png"); }',
    '<a href="/blog/effortless-onboarding">Read the post</a>',
    '<div className="cutting-edge-banner">New</div>',
    '<div className={"seamless"}>New</div>',
    "<div className={'effortless'}>New</div>",
    '<img src="/images/all-in-one-pattern.png" alt="" />',
  ].join("\n") + "\n";
  assert.deepStrictEqual(buzz(quiet, "Hero.tsx"), []);
  assert.deepStrictEqual(buzz(".cutting-edge { padding: 8px; }\n", "hero.css"), []);
  // Near misses in the same file still report: this is copy a user reads.
  assert.deepStrictEqual(buzz([
    "<p>Seamless sync across devices.</p>",
    "<p>Effortlessly plan your week</p>",
    "<h2>Cutting-edge tools, without the setup.</h2>",
    "<p>Fast. Seamless.</p>",
  ].join("\n") + "\n", "Copy.tsx"), [1, 2, 3, 4]);
  // A leading dot is only an identifier before a selector or a quoted key.
  assert.deepStrictEqual(buzz("<h2>Fast.Secure.Seamless.Simple.</h2>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(buzz('<p>{{ t("pricing.all-in-one") }}</p>\n', "page.html"), []);
  assert.deepStrictEqual(buzz('.hero { background-image: url("/img/seamless-bg.png"); }\n.seamless, .cutting-edge:hover { gap: 0; }\n', "hero.css"), []);
  assert.deepStrictEqual(buzz('const superchargeButton = 1;\nconst flags = { superchargeMode: true };\n<div className="supercharge_banner">New</div>\n', "Flags.tsx"), []);
  assert.deepStrictEqual(buzz("<p>Fast.Seamless, secure.</p>\n<p>Supercharged sync.</p>\n", "Hero.tsx"), [1, 2]);
});

test("template-theme flags the current create-vite starter (issue #651)", () => {
  // Issue #651: create-vite replaced its starter templates in January 2026
  // (vitejs/vite#21432), so the old #646cff / #535bf2 link colors are gone and the
  // accent is #aa3bff. The starter screen now says "save to test HMR".
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "template-theme").map((f) => f.line);
  assert.deepStrictEqual(lines(":root {\n  --accent: #aa3bff;\n  --accent-bg: rgba(170, 59, 255, 0.1);\n}\n", "index.css"), [2]);
  assert.deepStrictEqual(lines('const accent = "#AA3BFF";\n', "App.tsx"), [1]);
  assert.deepStrictEqual(lines("<style>\n.a { color: #aa3bff; }\n</style>\n", "App.vue"), [2]);
  assert.deepStrictEqual(lines("<p>\n  Edit <code>src/App.tsx</code> and save to test <code>HMR</code>\n</p>\n", "App.tsx"), [2]);
  // The old starter is still reported.
  assert.deepStrictEqual(lines("a { color: #646cff; }\n", "index.css"), [1]);
  // Near misses: #c084fc is the starter's dark-mode accent but also Tailwind's
  // purple-400, and the starter text without its markup is plain copy.
  assert.deepStrictEqual(lines(":root {\n  --accent-dark: #c084fc;\n}\n", "index.css"), []);
  assert.deepStrictEqual(lines(":root {\n  --accent: #aa3bf0;\n}\n", "index.css"), []);
  assert.deepStrictEqual(lines("<p>Edit the file and save to test HMR</p>\n", "App.tsx"), []);
});

test("template-theme flags the create-vue starter's green and its created-a-project line (issue #1132)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "template-theme").map((f) => f.line);
  assert.deepStrictEqual(lines("a,\n.green {\n  text-decoration: none;\n  color: hsla(160, 100%, 37%, 1);\n}\n", "main.css"), [4]);
  assert.deepStrictEqual(lines("a { color: hsla(160,100%,37%,1); }\n", "main.css"), [1]);
  assert.deepStrictEqual(lines("<h3>\n  You’ve successfully created a project with\n  <a href=\"https://vite.dev/\">Vite</a> +\n  <a href=\"https://vuejs.org/\">Vue 3</a>.\n</h3>\n", "HelloWorld.vue"), [2]);
  assert.deepStrictEqual(lines("<h3>\n  You've successfully created a project with Vite + Vue 3.\n</h3>\n", "HelloWorld.vue"), [2]);
  // Still one finding per file.
  assert.deepStrictEqual(lines("<h3>You’ve successfully created a project with Vue</h3>\n<style>\na { color: hsla(160, 100%, 37%, 1); }\n</style>\n", "HelloWorld.vue"), [1]);
  // The older starters still report.
  assert.deepStrictEqual(lines("<h1>Welcome to Your Vue.js App</h1>\n", "HelloWorld.vue"), [1]);
  assert.deepStrictEqual(lines("a { color: #646cff; }\n", "style.css"), [1]);
  // Near misses: another green, and copy that only starts alike.
  assert.deepStrictEqual(lines("a { color: hsla(160, 100%, 40%, 1); }\n", "main.css"), []);
  assert.deepStrictEqual(lines("a { color: hsla(150, 100%, 37%, 1); }\n", "main.css"), []);
  assert.deepStrictEqual(lines("<p>You’ve successfully created an account</p>\n", "Signup.vue"), []);
});

test("ignore comments from before the rename still work", () => {
  const src = '// unslopovich-ignore oops-error\nconst a = "Oops";\nconst b = "Oops"; // unslopovich-ignore\nconst c = "Oops";\n';
  assert.deepStrictEqual(scanSource(src, "a.ts").map((f) => f.line), [4]);
});

test("ignored rules are skipped", () => {
  assert.deepStrictEqual(scanSource('const a = "Oops";', "a.ts", { ignoreRules: ["oops-error"] }), []);
});

test("style percentages and scale multipliers are not findings", () => {
  const src = [
    "<View style={{ width: '80%', maxWidth: '100%' }} />",
    "<Text maxFontSizeMultiplier={1.5}>Hi</Text>",
    "<ScrollView horizontal>{chips.map((c) => <Chip key={c} />)}</ScrollView>",
    "const ref = useAnimatedRef<ScrollView>()",
  ].join("\n");
  assert.deepStrictEqual(scanSource(src, "a.tsx"), []);
});

test("fixed-text-size flags fontSize divided by the font scale (issue #1154)", () => {
  // Dividing a size by the font scale cancels the scaling React Native
  // applies, so the text never grows — the same as allowFontScaling={false}.
  const fixed = (src) => scanSource(src, "Title.tsx", { kind: "mobile" })
    .filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  assert.deepStrictEqual(fixed("<Text style={{ fontSize: 16 / PixelRatio.getFontScale() }}>Hi</Text>\n"), [1]);
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({ title: { fontSize: 20 / PixelRatio.getFontScale() } });\n"), [1]);
  assert.deepStrictEqual(fixed("const { fontScale } = useWindowDimensions();\nreturn <Text style={{ fontSize: 16 / fontScale }}>Hi</Text>;\n"), [2]);
  // The existing opt-out still reports.
  assert.deepStrictEqual(fixed("<Text allowFontScaling={false}>Hi</Text>\n"), [1]);
  // A plain size, and reading the scale without dividing a size by it, stay quiet.
  assert.deepStrictEqual(fixed("<Text style={{ fontSize: 16 }}>Hi</Text>\n"), []);
  assert.deepStrictEqual(fixed("const large = PixelRatio.getFontScale() > 1.3;\n"), []);
  // The same text inside a string stays quiet.
  assert.deepStrictEqual(fixed('const s = "fontSize: 16 / PixelRatio.getFontScale()";\n'), []);
});

test("fixed-text-size flags a compound or multiline fontSize divided by the font scale (PR #1181)", () => {
  const fixed = (src) => scanSource(src, "Title.tsx", { kind: "mobile" })
    .filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  // A comma inside the numerator's own call does not end the value.
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({ title: { fontSize: Math.min(16, 20) / fontScale } });\n"), [1]);
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({ title: { fontSize: Math.max(14, 20) / PixelRatio.getFontScale() } });\n"), [1]);
  // A newline between the numerator and the slash does not end the value.
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({\n  title: {\n    fontSize: 16\n      / PixelRatio.getFontScale(),\n  },\n});\n"), [3]);
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({\n  title: {\n    fontSize: Math.min(\n      16,\n      20,\n    ) / fontScale,\n  },\n});\n"), [3]);
  // The value still ends at the next property, so a division in a later
  // property is not attributed to fontSize.
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({\n  title: { fontSize: 16, lineHeight: 20 / fontScale },\n});\n"), []);
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({\n  title: {\n    fontSize: 16,\n    lineHeight: 20 / fontScale,\n  },\n});\n"), []);
});

test("fixed-text-size flags a quoted fontSize divided by the font scale (PR #1181)", () => {
  const fixed = (src) => scanSource(src, "Title.tsx", { kind: "mobile" })
    .filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  // Quoted keys are still property keys: blankLiterals removes the key, so
  // the matcher reads it in the raw code and checks it against the literals.
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({ title: { \"fontSize\": 20 / PixelRatio.getFontScale() } });\n"), [1]);
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({ title: { 'fontSize': 16 / fontScale } });\n"), [1]);
  assert.deepStrictEqual(fixed("const styles = StyleSheet.create({ title: { \"fontSize\": 16 / dims.fontScale } });\n"), [1]);
  // A quoted key inside a string is text, not a key, and stays quiet.
  assert.deepStrictEqual(fixed("const s = '{\"fontSize\": 16 / PixelRatio.getFontScale()}';\n"), []);
  assert.deepStrictEqual(fixed("const s = '\"fontSize\": 16 / fontScale';\n"), []);
});

test("emoji pickers are not icon findings, labeled emoji are", () => {
  assert.deepStrictEqual(scanSource("const picks = ['😀', '😂', '🎉'];", "a.ts"), []);
  assert.deepStrictEqual(scanSource("<Text>🚀 Fast</Text>", "a.tsx").map((f) => f.rule), ["emoji-icon"]);
});

test("emoji-icon ignores emoji in Swift's os_log messages (issue #1137)", () => {
  const lines = (src) => scanSource(src, "Store.swift", { kind: "mobile" }).filter((f) => f.rule === "emoji-icon").map((f) => f.line);
  // The issue's repro: os_log is a log call, with or without a log type first.
  assert.deepStrictEqual(lines('import os\nos_log("✅ Saved profile")\n'), []);
  assert.deepStrictEqual(lines('import os\nos_log(.error, "❌ Upload failed")\n'), []);
  assert.deepStrictEqual(lines('import os\nos_log("%{public}@ ✅ saved", log: .default, type: .info, name)\n'), []);
  assert.deepStrictEqual(lines('import os\nos_log(\n  .debug,\n  "🚀 Upload started"\n)\n'), []);
  // NSLog and Logger stay quiet as before, and UI copy after a closed os_log still reports.
  assert.deepStrictEqual(lines('import os\nNSLog("✅ Saved profile")\nlogger.info("✅ Saved profile")\n'), []);
  assert.deepStrictEqual(lines('import SwiftUI\nos_log("✅ Saved"); Text("🚀 Fast")\n'), [2]);
  assert.deepStrictEqual(lines('import SwiftUI\nText("🚀 Fast")\n'), [2]);
  // A function that only ends in os_log is not the log call.
  assert.deepStrictEqual(lines('import SwiftUI\nshow_os_log("🚀 Fast")\n'), [2]);
  assert.deepStrictEqual(lines('import SwiftUI\ncaféos_log("🚀 Fast")\n'), [2]);
});

test("emoji-icon reads an emoji in its own span (issue #1323)", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<span>\u26a1</span> Instant sync\n"), ["emoji-icon"]);
  assert.deepStrictEqual(rulesFor('<span className="text-2xl">\u26a1</span> Instant sync\n'), ["emoji-icon"]);
  assert.deepStrictEqual(rulesFor('<li><span aria-hidden="true">\ud83d\udd12</span>Private by default</li>\n'), ["emoji-icon"]);
  assert.deepStrictEqual(rulesFor("<h3>Instant sync <span>\u26a1</span></h3>\n"), ["emoji-icon"]);
  assert.deepStrictEqual(rulesFor('<button aria-label="Celebrate"><span>\ud83c\udf89</span></button>\n'), []);
  assert.deepStrictEqual(rulesFor("<li><span>\u2728</span> Magic</li>\n"), ["sparkle-icon"]);
  // The inline form keeps reporting, and an emoji with no label beside it stays quiet.
  assert.deepStrictEqual(rulesFor("<p>\ud83d\ude80 Ship faster</p>\n"), ["emoji-icon"]);
  assert.deepStrictEqual(rulesFor("<span>\ud83d\ude80</span>\n"), []);
});

test("emoji-icon reports an emoji stored as an icon field (issue #1083)", () => {
  const lines = (src, file = "features.ts") => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "emoji-icon").map((f) => f.line);
  assert.deepStrictEqual(lines('export const features = [\n  { icon: "🚀", title: "Fast" },\n  { icon: "🔒", title: "Secure" },\n];\n'), [2, 3]);
  assert.deepStrictEqual(lines('const steps = [{ title: "Connect", icon: "⚙️" }];\n'), [1]);
  assert.deepStrictEqual(lines("const steps = [{ 'icon': '🧩', title: 'Plugins' }, { \"icon\": \"👩‍💻\", title: 'Devs' }];\n"), [1]);
  assert.deepStrictEqual(lines('export const features = [\n  { title: "🚀 Fast" },\n];\n'), [2]);
  // Other keys with a lone emoji, the sparkle (left to sparkle-icon) and an icon name stay quiet.
  assert.deepStrictEqual(lines('export const reactions = [{ emoji: "🚀", label: "Rocket" }];\n'), []);
  assert.deepStrictEqual(lines('const picker = [{ reaction: "🚀", label: "Rocket" }];\n'), []);
  assert.deepStrictEqual(lines('const items = [{ icon: "✨", title: "Magic" }];\n'), []);
  assert.deepStrictEqual(lines('const items = [{ icon: "rocket", title: "Fast" }, { icon: Rocket, title: "Fast" }];\n'), []);
  assert.deepStrictEqual(lines('const items = [{ myicon: "🚀", title: "Fast" }];\n'), []);
  // JSX / HTML icon attributes work the same way as object icon keys.
  assert.deepStrictEqual(lines('<FeatureCard icon="🚀" title="Fast" />\n', "Features.tsx"), [1]);
  assert.deepStrictEqual(lines('<FeatureCard icon={"🔒"} title="Secure" />\n', "Features.tsx"), [1]);
  assert.deepStrictEqual(lines('<FeatureCard emoji="🚀" title="Fast" />\n', "Features.tsx"), []);
  assert.deepStrictEqual(lines('<FeatureCard icon="✨" title="Magic" />\n', "Features.tsx"), []);
});

test("emoji-icon ignores native logs while still reporting UI copy (issue #636)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "mobile" })
    .filter((f) => f.rule === "emoji-icon").map((f) => f.line);
  assert.deepStrictEqual(lines([
    'print("✅ Saved profile")',
    'NSLog("✅ Saved profile")',
    'print(',
    '  "✅ Saved profile"',
    '); Text("🚀 Fast")',
  ].join("\n"), "Store.swift"), [5]);
  assert.deepStrictEqual(lines([
    'Log.d(TAG, "🚀 Upload started")',
    'Log.e(TAG, "🚀 Upload started")',
    'Timber.d("🚀 Upload started")',
    'Text("🚀 Fast")',
  ].join("\n"), "Screen.kt"), [4]);
  assert.deepStrictEqual(lines([
    "debugPrint('✅ Saved profile');",
    "print('✅ Saved profile');",
    "Text('✅ Done');",
  ].join("\n"), "screen.dart"), [3]);
  assert.deepStrictEqual(lines([
    'console.log("🚀 Upload started");',
    'new Response("🚀 Upload started");',
    'throw new Error("🚀 Upload started");',
    '<Text>🚀 Fast</Text>',
  ].join("\n"), "Screen.tsx"), [4]);
  assert.deepStrictEqual(lines([
    'print("""',
    '    ( ✅ Saved profile',
    '    """)',
    'Text("🚀 Fast")',
  ].join("\n"), "Store.swift"), [4]);
  assert.deepStrictEqual(lines([
    "print(r'\\');",
    'Text("🚀 Fast");',
  ].join("\n"), "screen.dart"), [2]);
  assert.deepStrictEqual(lines([
    'print(#"\\"#)',
    'print(##"""',
    '    ( ✅ Saved profile',
    '    """##)',
    'Text("🚀 Fast")',
  ].join("\n"), "Store.swift"), [5]);
});

test("an emoji beside a number or an interpolated value and a word is still an icon stand-in", () => {
  const rules = (src, file) => scanSource(src, file).map((f) => f.rule);
  assert.deepStrictEqual(rules("<span>🔥 0-day streak</span>", "a.html"), ["emoji-icon"]);
  assert.deepStrictEqual(rules("el.textContent = `🔥 ${streak}-day streak`;", "a.js"), ["emoji-icon"]);
  assert.deepStrictEqual(rules("<Text>🔥 {streak}-day streak</Text>", "a.tsx"), ["emoji-icon"]);
  // A bare count, or a log line, has no word beside the emoji.
  assert.deepStrictEqual(rules("<Text>🔥 7</Text>", "a.tsx"), []);
  assert.deepStrictEqual(rules("<Text>🔥 {count}</Text>", "a.tsx"), []);
  assert.deepStrictEqual(rules("console.log(`🔥 ${n} rows`)", "a.ts"), []);
});

test("emoji-icon and oops-error leave a static Logger call alone", () => {
  const rules = (src, file = "main.ts") => scanSource(`${src}\n`, file, { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rules('Logger.log("🚀 Backend is running");'), []);
  assert.deepStrictEqual(rules("Logger.warn(`🔥 ${n} rows`);"), []);
  assert.deepStrictEqual(rules('Logger.error("Something went wrong", err);'), []);
  assert.deepStrictEqual(rules('Logger.log("started"); toast("🚀 Backend is running");'), ["emoji-icon"]);
  assert.deepStrictEqual(rules('setLogger("🚀 Backend is running");'), ["emoji-icon"]);
  assert.deepStrictEqual(rules('EventLogger.show("🚀 Backend is running");'), ["emoji-icon"]);
});

test("emoji-icon reads a Swift interpolation as the label beside an emoji", () => {
  const rules = (src, file = "StreakCard.swift") => scanSource(src, file, { kind: "mobile" }).map((f) => f.rule);
  // Swift spells the interpolated label \(streak), the way the file above
  // spells it ${streak} and {streak}.
  assert.deepStrictEqual(rules('Text("🔥 \\(streak)-day streak")'), ["emoji-icon"]);
  assert.deepStrictEqual(rules('Text("🔥 \\(streak) day streak")'), ["emoji-icon"]);
  assert.deepStrictEqual(rules('Label("🔥 \\(folders.count) folders", systemImage: "folder")'), ["emoji-icon"]);
  // Without a word beside the emoji there is nothing to read as a label, and
  // parentheses in the copy are not an interpolation.
  assert.deepStrictEqual(rules('Text("🔥 \\(streak)")'), []);
  assert.deepStrictEqual(rules('Text("🔥 (streak) days")'), []);
  // A log line is still not copy.
  assert.deepStrictEqual(rules('print("🔥 \\(n) rows")'), []);
});

test("the slop hue band", () => {
  assert.ok(isSlopHue("7C3AED")); // violet
  assert.ok(isSlopHue("6366F1")); // indigo
  assert.ok(isSlopHue("EC4899")); // pink
  assert.ok(!isSlopHue("1B6E5A")); // green
  assert.ok(!isSlopHue("0A7EA4")); // teal blue
  assert.ok(!isSlopHue("777777")); // gray
});

test("slop-gradient catches the #667eea to #764ba2 purple gradient (issue #755)", () => {
  assert.ok(isSlopHue("764BA2"));
  assert.ok(!isSlopHue("64748B")); // Tailwind slate
  assert.ok(!isSlopHue("3B82F6")); // Tailwind blue
  assert.ok(!isSlopHue("6B6B80")); // gray-purple

  const rules = (src, file) =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "slop-gradient").map((f) => f.line);

  assert.deepStrictEqual(rules(".hero { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }\n", "site.css"), [1]);
  assert.deepStrictEqual(rules('<div className="bg-gradient-to-r from-[#667eea] to-[#764ba2]" />\n', "Hero.tsx"), [1]);
  assert.deepStrictEqual(
    scanSource("val hero = Brush.linearGradient(listOf(Color(0xFF667EEA), Color(0xFF764BA2)))\n", "Hero.kt", { kind: "mobile" })
      .filter((f) => f.rule === "slop-gradient")
      .map((f) => f.line),
    [1],
  );
  // Blue-to-cyan stays quiet.
  assert.deepStrictEqual(rules(".hero { background: linear-gradient(135deg, #3b82f6 0%, #06b6d4 100%); }\n", "site.css"), []);
});

test("exit codes and json shape", () => {
  const log = console.log;
  let out = "";
  console.log = (s) => (out += s);
  try {
    assert.strictEqual(main([path.join(fixtures, "slop"), "--json"]), 2);
    const parsed = JSON.parse(out);
    assert.strictEqual(parsed.version, 1);
    assert.ok(parsed.findings.every((f) => f.rule && f.severity && f.file && f.line && f.message && f.fix));
    out = "";
    assert.strictEqual(main([path.join(fixtures, "clean")]), 0);
  } finally {
    console.log = log;
  }
  const err = console.error;
  let errOut = "";
  console.error = (s) => (errOut += s);
  try {
    assert.strictEqual(main(["--ignore", "not-a-rule"]), 1);
    assert.strictEqual(main(["--nope"]), 1);
    errOut = "";
    assert.strictEqual(main(["--platform", "desktop"]), 1);
    assert.strictEqual(errOut, "Unknown platform: desktop. Choose from mobile, web, universal.");
    errOut = "";
    assert.strictEqual(main(["--platform"]), 1);
    assert.strictEqual(errOut, "Missing value for --platform. Choose from mobile, web, universal.");
    // A following flag is not a value (issue #1368), same as --ignore.
    errOut = "";
    assert.strictEqual(main(["--platform", "--json", path.join(fixtures, "clean")]), 1);
    assert.strictEqual(errOut, "Missing value for --platform. Choose from mobile, web, universal.");
    errOut = "";
    assert.strictEqual(main(["--fail-on", "--json", path.join(fixtures, "clean")]), 1);
    assert.strictEqual(errOut, "Missing value for --fail-on. Choose from critical, noticeable, minor.");
    // A short option still counts as an unknown value (issue #478).
    errOut = "";
    assert.strictEqual(main(["--fail-on", "-v"]), 1);
    assert.strictEqual(errOut, "Unknown severity: -v. Choose from critical, noticeable, minor.");
  } finally {
    console.error = err;
  }
});

test("--sarif writes SARIF 2.1.0 that GitHub code scanning reads", () => {
  const log = console.log;
  let out = "";
  console.log = (s) => (out += s);
  try {
    // Same exit code as --json: findings at or above --fail-on fail the scan.
    assert.strictEqual(main([path.join(fixtures, "slop"), "--sarif"]), 2);
  } finally {
    console.log = log;
  }
  const sarif = JSON.parse(out);
  assert.strictEqual(sarif.version, "2.1.0");
  assert.strictEqual(sarif.$schema, "https://json.schemastore.org/sarif-2.1.0.json");
  const [run] = sarif.runs;
  assert.strictEqual(run.tool.driver.name, "unslop-anything");
  // One SARIF rule per detector rule, with the message, the fix as help, and family and severity.
  assert.deepStrictEqual(run.tool.driver.rules.map((r) => r.id), rules.map((r) => r.id));
  for (const [i, r] of run.tool.driver.rules.entries()) {
    assert.strictEqual(r.shortDescription.text, rules[i].message);
    assert.strictEqual(r.help.text, rules[i].fix);
    assert.strictEqual(r.fullDescription.text, `${rules[i].message} ${rules[i].fix}`);
    assert.deepStrictEqual(r.properties, { family: rules[i].family, severity: rules[i].severity });
  }
  // One result per finding: rule, level, file and line.
  const findings = scan([path.join(fixtures, "slop")]).findings;
  assert.strictEqual(run.results.length, findings.length);
  const level = { critical: "error", noticeable: "warning", minor: "note" };
  for (const [i, res] of run.results.entries()) {
    const f = findings[i];
    assert.strictEqual(res.ruleId, f.rule);
    assert.strictEqual(run.tool.driver.rules[res.ruleIndex].id, f.rule);
    assert.strictEqual(res.level, level[f.severity]);
    assert.strictEqual(res.message.text, f.message);
    const loc = res.locations[0].physicalLocation;
    assert.strictEqual(loc.region.startLine, f.line);
    // The finding's path is relative to the current folder: the URI keeps it relative, with
    // forward slashes also on Windows, so GitHub resolves it against the repository root.
    assert.ok(!path.isAbsolute(f.file), f.file);
    assert.strictEqual(loc.artifactLocation.uri, f.file.split(path.sep).map(encodeURIComponent).join("/"));
  }
  assert.deepStrictEqual(run.invocations, [{ executionSuccessful: true }]);
});

test("--sarif names a file, keeps relative paths relative, and refuses --json beside it", () => {
  const os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop sarif "));
  const file = path.join(dir, "out.sarif");
  const log = console.log;
  const cwd = process.cwd();
  let out = "";
  console.log = (s) => (out += s);
  try {
    // A relative scan path gives a relative URI, segment by segment percent-encoded.
    fs.mkdirSync(path.join(dir, "my app#1"));
    fs.copyFileSync(path.join(fixtures, "slop", "HomeScreen.tsx"), path.join(dir, "my app#1", "Home Screen.tsx"));
    process.chdir(dir);
    assert.strictEqual(main(["my app#1", "--sarif", file]), 2);
    assert.strictEqual(out, "", "the SARIF goes to the file, not stdout");
    const uris = JSON.parse(fs.readFileSync(file, "utf8")).runs[0].results.map(
      (r) => r.locations[0].physicalLocation.artifactLocation.uri
    );
    assert.ok(uris.length > 0);
    assert.ok(uris.every((u) => u === "my%20app%231/Home%20Screen.tsx"), uris.join(", "));
    // A clean scan is an empty result list, not an error.
    process.chdir(cwd);
    assert.strictEqual(main([path.join(fixtures, "clean"), "--sarif", file]), 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, "utf8")).runs[0].results, []);
    // A folder with nothing to scan is an error (exit 1), and the SARIF says the run did not succeed.
    fs.mkdirSync(path.join(dir, "empty"));
    const err = console.error;
    console.error = () => {};
    try {
      assert.strictEqual(main([path.join(dir, "empty"), "--sarif", file]), 1);
    } finally {
      console.error = err;
    }
    const [invocation] = JSON.parse(fs.readFileSync(file, "utf8")).runs[0].invocations;
    assert.strictEqual(invocation.executionSuccessful, false);
    assert.strictEqual(invocation.toolExecutionNotifications.length, 1);
  } finally {
    process.chdir(cwd);
    console.log = log;
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const err = console.error;
  let errOut = "";
  console.error = (s) => (errOut += s);
  try {
    assert.strictEqual(main([path.join(fixtures, "slop"), "--sarif", "--json"]), 1);
    assert.strictEqual(errOut, "Choose one of --json and --sarif.");
    errOut = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--sarif="]), 1);
    assert.strictEqual(errOut, "Missing value for --sarif. Pass a .sarif or .json file.");
  } finally {
    console.error = err;
  }
  const equalsDir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop sarif equals "));
  const sarifEquals = path.join(equalsDir, "unslop.sarif");
  const jsonEquals = path.join(equalsDir, "out.json");
  try {
    assert.strictEqual(main([path.join(fixtures, "slop"), `--sarif=${sarifEquals}`]), 2);
    assert.strictEqual(JSON.parse(fs.readFileSync(sarifEquals, "utf8")).version, "2.1.0");
    assert.strictEqual(main([path.join(fixtures, "clean"), `--sarif=${jsonEquals}`]), 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(jsonEquals, "utf8")).runs[0].results, []);
  } finally {
    fs.rmSync(equalsDir, { recursive: true, force: true });
  }
});

test("--fail-on chooses which severity fails the scan", () => {
  const log = console.log;
  let out = "";
  console.log = (s) => (out += s);
  try {
    // The slop fixture has only noticeable and minor findings today
    // (no rule is critical yet), so --fail-on critical passes the scan
    // while still printing every finding.
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on", "critical"]), 0);
    assert.match(out, /\d+ findings/);
    out = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on", "noticeable"]), 2);
    out = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on", "minor"]), 2);
    // the --flag=value form works the same (issue #1432)
    out = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on=critical"]), 0);
    out = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on=noticeable", "--platform=web", "--ignore=welcome-back,em-dash"]), 2);
  } finally {
    console.log = log;
  }
  const err = console.error;
  let errOut = "";
  console.error = (s) => (errOut += s);
  try {
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on", "bogus"]), 1);
    assert.strictEqual(errOut, "Unknown severity: bogus. Choose from critical, noticeable, minor.");
    errOut = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on"]), 1);
    assert.strictEqual(errOut, "Missing value for --fail-on. Choose from critical, noticeable, minor.");
    errOut = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--fail-on="]), 1);
    assert.strictEqual(errOut, "Missing value for --fail-on. Choose from critical, noticeable, minor.");
    errOut = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--platform="]), 1);
    assert.strictEqual(errOut, "Missing value for --platform. Choose from mobile, web, universal.");
  } finally {
    console.error = err;
  }
});

test("--ignore errors cleanly when value is missing or followed by another flag", () => {
  const err = console.error;
  let errOut = "";
  console.error = (m) => {
    errOut += m;
  };
  try {
    assert.strictEqual(main([path.join(fixtures, "slop"), "--ignore"]), 1);
    assert.strictEqual(
      errOut,
      "Missing value for --ignore. Pass rule ids separated by commas; see --list-rules."
    );
    errOut = "";
    assert.strictEqual(main([path.join(fixtures, "slop"), "--ignore", "--json"]), 1);
    assert.strictEqual(
      errOut,
      "Missing value for --ignore. Pass rule ids separated by commas; see --list-rules."
    );
  } finally {
    console.error = err;
  }
});

test("--list-rules shows stacks and platforms, and --json includes them", () => {
  const log = console.log;
  let out = "";
  console.log = (s) => (out += s);
  try {
    assert.strictEqual(main(["--list-rules"]), 0);
    assert.strictEqual(out.split("Stacks: ").length - 1, rules.length);
    assert.ok(out.includes("Stacks: all | Platforms: all")); // slop-gradient: no restriction
    assert.ok(out.includes("Stacks: all | Platforms: mobile, universal")); // drawer-nav
    assert.ok(out.includes("Stacks: js, web, css | Platforms: mobile")); // hover-only
    out = "";
    assert.strictEqual(main(["--list-rules", "--json"]), 0);
    const listed = JSON.parse(out);
    assert.strictEqual(listed.length, rules.length);
    const byId = new Map(listed.map((r) => [r.id, r]));
    for (const r of listed) {
      assert.ok(r.id && r.severity && r.family && r.message && r.fix);
      assert.ok("stacks" in r && "platforms" in r);
    }
    assert.deepStrictEqual(byId.get("slop-gradient").stacks, "all");
    assert.deepStrictEqual(byId.get("slop-gradient").platforms, "all");
    assert.deepStrictEqual(byId.get("nested-cards").stacks, ["js", "kotlin", "dart", "web", "xml", "swift"]);
    assert.deepStrictEqual(byId.get("nested-cards").platforms, "all");
    assert.deepStrictEqual(byId.get("drawer-nav").stacks, "all");
    assert.deepStrictEqual(byId.get("drawer-nav").platforms, ["mobile", "universal"]);
    assert.deepStrictEqual(byId.get("hover-only").stacks, ["js", "web", "css"]);
    assert.deepStrictEqual(byId.get("hover-only").platforms, ["mobile"]);
  } finally {
    console.log = log;
  }
});

test("a quote inside a regex literal does not hide a real comment", () => {
  assert.deepStrictEqual(scanSource('const quote = /"/g; // Oops\n', "a.ts"), []);
  assert.deepStrictEqual(scanSource("<Text>Hi</Text> // Oops\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource('const r = a / b; const s = "Oops";\n', "a.ts").map((f) => f.rule), ["oops-error"]);
});

test("horizontal={false} is still a vertical list", () => {
  const src = "<ScrollView horizontal={false}>{items.map((i) => <Row key={i} />)}</ScrollView>";
  assert.deepStrictEqual(scanSource(src, "a.tsx").map((f) => f.rule), ["unvirtualized-list"]);
});

test("unvirtualized-list flags a FlatList nested inside a plain ScrollView", () => {
  const lines = (src, file = "List.tsx") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  assert.deepStrictEqual(lines("<ScrollView>\n  <FlatList data={items} renderItem={({item}) => <Row item={item} />} />\n</ScrollView>\n"), [1]);
  assert.deepStrictEqual(lines("<ScrollView>\n  <SectionList sections={s} renderItem={({item}) => <Row item={item} />} />\n</ScrollView>\n"), [1]);
  assert.deepStrictEqual(lines("<ScrollView>\n  <FlatList horizontal={false} data={s} renderItem={r} />\n</ScrollView>\n"), [1]);
  // A horizontal row of chips is short, a FlatList on its own is virtualized, and a map is still the original case.
  assert.deepStrictEqual(lines("<ScrollView>\n  <FlatList horizontal data={chips} renderItem={({item}) => <Chip item={item} />} />\n</ScrollView>\n"), []);
  assert.deepStrictEqual(lines("<FlatList data={items} renderItem={({item}) => <Row item={item} />} />\n"), []);
  assert.deepStrictEqual(lines("<ScrollView>\n  {items.map(i => <Row item={i} />)}\n</ScrollView>\n"), [1]);
});

test("unvirtualized-list reads ScrollView props with tagEnd so arrows before horizontal stay quiet", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  assert.deepStrictEqual(rulesFor("<ScrollView onScroll={(e) => log(e)} horizontal>{chips.map((c) => <Chip key={c} />)}</ScrollView>\n"), []);
  assert.deepStrictEqual(rulesFor("<ScrollView style={{ padding: count > 0 ? 8 : 0 }} horizontal>{chips.map((c) => <Chip key={c} />)}</ScrollView>\n"), []);
  assert.deepStrictEqual(rulesFor("<ScrollView stickyHeaderIndices={headers.map((_, i) => i)}><Text>Static</Text></ScrollView>\n"), []);
  // Vertical ScrollViews with arrow props still flag, and a self-closing ScrollView does not swallow a later one.
  assert.deepStrictEqual(rulesFor("<ScrollView onScroll={(e) => log(e)}>{items.map((i) => <Row key={i} />)}</ScrollView>\n"), [1]);
  assert.deepStrictEqual(rulesFor("<ScrollView onScroll={(e) => log(e)} horizontal={false}>{items.map((i) => <Row key={i} />)}</ScrollView>\n"), [1]);
  assert.deepStrictEqual(rulesFor("<ScrollView horizontal={undefined}>{items.map((i) => <Row key={i} />)}</ScrollView>\n"), [1]);
  assert.deepStrictEqual(scanSource("Column(Modifier.verticalScroll(state)) {\n  for(item in items) { Text(item) }\n}\n", "List.kt", { kind: "mobile" }).filter((f) => f.rule === "unvirtualized-list").map((f) => f.line), [1]);
  assert.deepStrictEqual(rulesFor("<ScrollView onScroll={(e) => log(e)} />\n<ScrollView>{items.map((i) => <Row key={i} />)}</ScrollView>\n"), [2]);
});

test("template-theme reads ThemeData's colorSchemeSeed (#1208)", () => {
  const rulesFor = (src) => scanSource(src, "main.dart", { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("theme: ThemeData(colorSchemeSeed: Colors.deepPurple),\n"), ["template-theme"]);
  // The long form still reports, and a brand seed or a bare color stays quiet.
  assert.deepStrictEqual(rulesFor("theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: Colors.deepPurple)),\n"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("theme: ThemeData(colorSchemeSeed: Colors.teal),\n"), []);
  assert.deepStrictEqual(rulesFor("final c = Colors.deepPurple;\n"), []);
  // The shorter seed argument is Dart only: a JS object with the same key is not Flutter.
  assert.deepStrictEqual(scanSource("const theme = { colorSchemeSeed: Colors.deepPurple };\n", "app.js", { kind: "web" }).map((f) => f.rule), []);
});

test("template-theme reads the current starter screens", () => {
  const rulesFor = (src, file = "A.tsx", kind = "web") => scanSource(src, file, { kind }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("Edit <code>src/App.tsx</code> and save to reload.\n"), ["template-theme"]);
  for (const name of ["SvelteKit", "Astro", "Remix", "SolidStart"]) {
    assert.deepStrictEqual(rulesFor(`<h1>Welcome to ${name}</h1>\n`), ["template-theme"]);
  }
  assert.deepStrictEqual(rulesFor("<h1>Welcome to Qwik <span class=\"lightning\">⚡️</span></h1>\n"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("<h1>Welcome to Remix!</h1>\n"), ["template-theme"]);
  // React Native's starter line is the starter too.
  assert.deepStrictEqual(rulesFor("<Text>Open up App.tsx to start working on your app!</Text>\n", "A.tsx", "mobile"), ["template-theme"]);
  // A real heading stays quiet, and so does one that only starts with a framework's name.
  assert.deepStrictEqual(rulesFor("<h1>Welcome to the dashboard</h1>\n"), []);
  for (const heading of ["Welcome to Solid Ground", "Welcome to Astro Labs", "Welcome to Remix Studio, our new home"]) {
    assert.deepStrictEqual(rulesFor(`<h1>${heading}</h1>\n`), []);
  }
});

test("Android color resources reach template-theme", () => {
  const src = '<resources>\n  <color name="purple_500">#6200EE</color>\n</resources>\n';
  assert.deepStrictEqual(scanSource(src, "colors.xml").map((f) => f.rule), ["template-theme"]);
  // Android Studio writes template colors with an alpha byte (#AARRGGBB).
  const alpha = '<resources>\n  <color name="purple_500">#FF6200EE</color>\n  <color name="purple_700">#FF3700B3</color>\n</resources>\n';
  assert.deepStrictEqual(scanSource(alpha, "colors.xml").map((f) => f.rule), ["template-theme"]);
  assert.deepStrictEqual(scanSource(".a { color: #FF6200EE; }\n", "a.css"), []);
});

test("template-theme catches Expo starter leftovers", () => {
  // Issue #74 repro: the default tint plus starter-screen imports.
  const src = 'const tintColorLight = "#0a7ea4";\nimport { HelloWave } from "@/components/HelloWave";\nimport ParallaxScrollView from "@/components/ParallaxScrollView";\n';
  assert.deepStrictEqual(scanSource(src, "Colors.ts", { kind: "mobile" }).map((f) => f.rule), ["template-theme"]);
  // Imports alone stay quiet so the components can be kept on purpose.
  const importsOnly = 'import { HelloWave } from "@/components/HelloWave";\nimport ParallaxScrollView from "@/components/ParallaxScrollView";\n';
  assert.deepStrictEqual(scanSource(importsOnly, "HomeScreen.tsx", { kind: "mobile" }), []);
  // JSX use in a screen is flagged, once per file.
  const used = 'import { HelloWave } from "@/components/HelloWave";\nimport ParallaxScrollView from "@/components/ParallaxScrollView";\n\nexport function HomeScreen() {\n  return (\n    <ParallaxScrollView>\n      <HelloWave />\n      <HelloWave />\n    </ParallaxScrollView>\n  );\n}\n';
  assert.deepStrictEqual(scanSource(used, "HomeScreen.tsx", { kind: "mobile" }).map((f) => f.rule), ["template-theme"]);
});

test("template-theme catches React Native NewAppScreen starter (issue #843)", () => {
  // The current RN template renders NewAppScreen from @react-native/new-app-screen.
  const used = 'import { NewAppScreen } from "@react-native/new-app-screen";\nexport default function App() {\n  return <NewAppScreen templateFileName="App.tsx" />;\n}\n';
  assert.deepStrictEqual(scanSource(used, "App.tsx", { kind: "mobile" }).map((f) => f.rule + ":" + f.line), ["template-theme:1"]);
  assert.deepStrictEqual(scanSource("export default () => <NewAppScreen />;\n", "App.tsx", { kind: "mobile" }).map((f) => f.rule), ["template-theme"]);
  // Older templates imported from the react-native package itself.
  const older = 'import { Colors, Header, LearnMoreLinks } from "react-native/Libraries/NewAppScreen";\nexport default function App() {\n  return <Header />;\n}\n';
  assert.deepStrictEqual(scanSource(older, "App.tsx", { kind: "mobile" }).map((f) => f.rule + ":" + f.line), ["template-theme:1"]);
  // A component whose name only starts the same stays quiet.
  const appointment = 'import { NewAppointmentScreen } from "@/screens/NewAppointmentScreen";\nexport default function Booking() {\n  return <NewAppointmentScreen />;\n}\n';
  assert.deepStrictEqual(scanSource(appointment, "Booking.tsx", { kind: "mobile" }), []);
  const sideEffect = 'import "@react-native/new-app-screen";\n';
  assert.deepStrictEqual(scanSource(sideEffect, "App.tsx", { kind: "mobile" }).map((f) => f.rule), ["template-theme"]);
  const legacySideEffect = 'import "react-native/Libraries/NewAppScreen";\n';
  assert.deepStrictEqual(scanSource(legacySideEffect, "App.tsx", { kind: "mobile" }).map((f) => f.rule), ["template-theme"]);
});

test("transition-all flags `all` anywhere in a transition list", () => {
  const flagged = ".x { transition: color .2s, all .3s; }\n";
  assert.deepStrictEqual(scanSource(flagged, "a.css").map((f) => f.rule), ["transition-all"]);
  const property = ".y { transition-property: all; }\n";
  assert.deepStrictEqual(scanSource(property, "a.css").map((f) => f.rule), ["transition-all"]);
  // A property name that merely starts with `all` is not `all`.
  const allInOne = ".a { transition: all-sorts .2s; }\n";
  assert.deepStrictEqual(scanSource(allInOne, "a.css"), []);
  const named = ".b { transition: color .2s; }\n";
  assert.deepStrictEqual(scanSource(named, "a.css"), []);
});

test("Less stylesheets are scanned like CSS", () => {
  // Issue #125: the issue's repro, saved as .less.
  const less = ".card {\n  transition: all 0.3s;\n}\n.card:hover { transform: scale(1.05); }\n";
  assert.deepStrictEqual(scanSource(less, "styles.less").map((f) => f.rule), ["hover-only", "transition-all", "hover-scale"]);
  assert.deepStrictEqual(scanSource(less, "styles.scss").map((f) => f.rule), ["hover-only", "transition-all", "hover-scale"]);
});

test("vague-button flags repeated native labels in SwiftUI and Compose (issue #985, #986)", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('Button("Learn more") { open(1) }\nButton("Learn more") { open(2) }\n', "Row.swift"), ["vague-button", "vague-button"]);
  assert.deepStrictEqual(rulesFor('TextButton(onClick = g) { Text("Learn more") }\nTextButton(onClick = g) { Text("Learn more") }\n', "Row.kt"), ["vague-button", "vague-button"]);
  // One label, a real purpose, and an accessibility label stay quiet.
  assert.deepStrictEqual(rulesFor('Button("Learn more") { open(1) }\n', "Row.swift"), []);
  assert.deepStrictEqual(rulesFor('Button("Learn more") { open(1) }.accessibilityLabel("About sync")\nButton("Learn more") { open(2) }.accessibilityLabel("About logs")\n', "Row.swift"), []);
});

test("vague-button leaves Submit in headings and plain text alone (issue #501)", () => {
  const rulesFor = (src, kind = "web") => scanSource(src, "a.tsx", { kind }).map((f) => f.rule);
  // The issue's repro: not a button or link, so quiet.
  assert.deepStrictEqual(rulesFor("<h1>Submit</h1>\n<p>Share a link with the community.</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<DialogTitle>Submit</DialogTitle>\n"), []);
  assert.deepStrictEqual(rulesFor("<Text style={styles.title}>Submit</Text>\n", "mobile"), []);
  // A closed button before the heading does not enclose it.
  assert.deepStrictEqual(rulesFor('<button type="button">Send order</button>\n<h2>Submit</h2>\n'), []);
  assert.deepStrictEqual(rulesFor('<head><link rel="stylesheet" href="a.css"></head>\n<h1>Submit</h1>\n'), []);
  // Text right after a closed button is outside it.
  assert.deepStrictEqual(rulesFor("<div><button>Save</button>Submit</div>\n"), []);
  // A nested button of the same kind does not close the outer one.
  assert.deepStrictEqual(rulesFor("<Pressable><Pressable><Text>Cancel</Text></Pressable><Text>Submit</Text></Pressable>\n", "mobile"), ["vague-button"]);
  // Still flagged inside a button or link, including a nested label.
  assert.deepStrictEqual(rulesFor("<button>Submit</button>\n"), ["vague-button"]);
  assert.deepStrictEqual(rulesFor('<button>{"Submit"}</button>\n'), ["vague-button"]);
  assert.deepStrictEqual(rulesFor("<Button>{'Click here'}</Button>\n"), ["vague-button"]);
  assert.deepStrictEqual(rulesFor('<h2>{"Submit"}</h2>\n'), []);
  assert.deepStrictEqual(rulesFor("<button>{submitLabel}</button>\n"), []);
  assert.deepStrictEqual(rulesFor("<Button>Submit</Button>\n"), ["vague-button"]);
  assert.deepStrictEqual(rulesFor("<Pressable onPress={send}><Text>Submit</Text></Pressable>\n", "mobile"), ["vague-button"]);
  assert.deepStrictEqual(rulesFor('<a href="/docs">Click here</a>\n'), ["vague-button"]);
  assert.deepStrictEqual(rulesFor("<el-button>Submit</el-button>\n"), ["vague-button"]);
  assert.deepStrictEqual(rulesFor("<v-btn>Submit</v-btn>\n"), ["vague-button"]);
  assert.deepStrictEqual(rulesFor("<TouchableOpacity onPress={go}>\n  <Text>Tap here</Text>\n</TouchableOpacity>\n", "mobile"), ["vague-button"]);
});

test("vague-button reads Submit, Click here and Tap here with a trailing arrow or ! (issue #1187)", () => {
  const rulesFor = (src, kind = "web") => scanSource(src, "Form.tsx", { kind }).filter((f) => f.rule === "vague-button").map((f) => f.rule);
  for (const tail of [" →", " ›", " »", " &rarr;", " &raquo;", "!", " !"]) {
    assert.deepStrictEqual(rulesFor(`<button type="submit">Submit${tail}</button>\n`), ["vague-button"], tail);
    assert.deepStrictEqual(rulesFor(`<a href="/docs">Click here${tail}</a>\n`), ["vague-button"], tail);
  }
  assert.deepStrictEqual(rulesFor("<Pressable onPress={go}><Text>Tap here →</Text></Pressable>\n", "mobile"), ["vague-button"]);
  // More words say what happens, so they stay quiet.
  assert.deepStrictEqual(rulesFor('<button type="submit">Submit order →</button>\n'), []);
  assert.deepStrictEqual(rulesFor('<a href="/file.zip">Click here to download »</a>\n'), []);
  // Outside a button or link, the arrow does not change anything (issue #501).
  assert.deepStrictEqual(rulesFor("<h2>Submit →</h2>\n"), []);
});

test("vague-button catches Swift, Compose and Flutter buttons", () => {
  assert.deepStrictEqual(scanSource('Button("Submit") { save() }', "a.swift").map((f) => f.rule), ["vague-button"]);
  assert.deepStrictEqual(scanSource('Button(onClick = {}) { Text("Submit") }', "a.kt").map((f) => f.rule), ["vague-button"]);
  assert.deepStrictEqual(scanSource('ElevatedButton(onPressed: save, child: Text("Submit"))', "a.dart").map((f) => f.rule), ["vague-button"]);
  // A vague string in the action code is not the label.
  assert.deepStrictEqual(scanSource('Button("Save") { analytics.track("Submit") }', "a.swift"), []);
  assert.deepStrictEqual(scanSource('Button(onClick = { log("Submit") }) { Text("Send order") }', "a.kt"), []);
  assert.deepStrictEqual(scanSource('ElevatedButton(onPressed: () => submitForm("Submit"), child: Text("Send"))', "a.dart"), []);
  assert.deepStrictEqual(scanSource('Button("submit") { save() }', "a.swift").map((f) => f.rule), ["vague-button"]);
  // A bare Text("Submit") outside a button call stays quiet.
  assert.deepStrictEqual(scanSource('Text("Submit")', "a.kt"), []);
  assert.deepStrictEqual(scanSource("Text('Submit')", "a.dart"), []);
  // Specific labels stay quiet.
  assert.deepStrictEqual(scanSource('Button("Save address")', "a.swift"), []);
  assert.deepStrictEqual(scanSource('Text("Save address")', "a.kt"), []);
});

test("vague-button reads extended floating action button labels (issue #622)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "mobile" })
    .filter((f) => f.rule === "vague-button").map((f) => f.line);
  assert.deepStrictEqual(lines([
    'ExtendedFloatingActionButton(onClick = { save() }) { Text("Submit") }',
    'ExtendedFloatingActionButton(text = { Text("Tap here") }, icon = { Icon(Icons.Default.Check, null) }, onClick = { save() })',
    'ExtendedFloatingActionButton(onClick = { save() }) { Text("Save address") }',
    'FloatingActionButton(onClick = { save() }) { Icon(Icons.Default.Add, null) }',
    'ExtendedFloatingActionButton(onClick = { confirm { Text("Submit") } }) { Text("Save address") }',
    'ExtendedFloatingActionButton(onClick = { confirm(text = { Text("Submit") }) }, text = { Text("Save address") })',
  ].join("\n"), "Screen.kt"), [1, 2]);
  assert.deepStrictEqual(lines([
    'FloatingActionButton.extended(onPressed: save, label: const Text("Submit"), icon: const Icon(Icons.check));',
    'FloatingActionButton.extended(onPressed: save, label: const Text("Save address"));',
    'FloatingActionButton(onPressed: save, child: const Icon(Icons.add));',
    'FloatingActionButton.extended(onPressed: () => confirm(const Text("Submit")), label: const Text("Save address"));',
    'FloatingActionButton.extended(onPressed: () => confirm(label: const Text("Submit")), label: const Text("Save address"));',
  ].join("\n"), "screen.dart"), [1]);
});

test("vague-button catches CupertinoButton, FilledTonalButton and ElevatedButton.icon (issue #471)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "vague-button").map((f) => f.line);
  assert.deepStrictEqual(lines("Widget a() => CupertinoButton(onPressed: save, child: Text('Submit'));\n", "a.dart"), [1]);
  assert.deepStrictEqual(lines("Widget b() => ElevatedButton.icon(onPressed: save, icon: Icon(Icons.send), label: Text('Submit'));\n", "a.dart"), [1]);
  assert.deepStrictEqual(lines('@Composable\nfun Form() {\n  FilledTonalButton(onClick = { save() }) { Text("Submit") }\n}\n', "a.kt"), [3]);
  // Specific labels and a bare Text("Submit") stay quiet.
  assert.deepStrictEqual(lines("Widget c() => CupertinoButton(child: Text('Save address'));\n", "a.dart"), []);
  assert.deepStrictEqual(lines('Text("Submit")\n', "a.kt"), []);
});

test("vague-button catches SwiftUI trailing-closure Button { ... } label: { ... }", () => {
  const lines = (src) => scanSource(src, "a.swift").filter((f) => f.rule === "vague-button").map((f) => f.line);
  assert.deepStrictEqual(lines('Button {\n  save()\n} label: {\n  Text("Submit")\n}\n'), [1]);
  assert.deepStrictEqual(lines('Button {\n  save()\n} label: {\n  HStack { Image(systemName: "arrow.right"); Text("Click here") }\n}\n'), [1]);
  assert.deepStrictEqual(lines('Button {\n  save()\n} label: {\n  Label("Tap here", systemImage: "hand.tap")\n}\n'), [1]);
  assert.deepStrictEqual(lines('Button(role: .destructive) {\n  deleteAll()\n} label: {\n  Text("Submit")\n}\n'), [1]);
  // Specific labels stay quiet even when the action closure mentions a vague word.
  assert.deepStrictEqual(lines('Button {\n  analytics.track("Submit")\n  let unused = Text("Submit")\n} label: {\n  Text("Save address")\n}\n'), []);
  assert.deepStrictEqual(lines('Button(role: .destructive) {\n  log("Submit")\n} label: {\n  Text("Delete account")\n}\n'), []);
  // A type named Button without a trailing label closure is not a SwiftUI button call,
  // and a lowercase helper like label("Submit") is not SwiftUI's Label view.
  assert.deepStrictEqual(lines('struct Button {\n  let title = Text("Submit")\n}\n'), []);
  assert.deepStrictEqual(lines('Button("Save") { label("Submit") }\n'), []);
});

test("vague-button reads a UIKit setTitle label (issue #567)", () => {
  const lines = (src) => scanSource(src, "CheckoutViewController.swift", { kind: "mobile" }).filter((f) => f.rule === "vague-button").map((f) => f.line);
  assert.deepStrictEqual(lines('override func viewDidLoad() {\n  submitButton.setTitle("Submit", for: .normal)\n}\n'), [2]);
  assert.deepStrictEqual(lines('button.setTitle("Click here", for: .normal)\n'), [1]);
  assert.deepStrictEqual(lines('button.setTitle("Tap here", for: [])\n'), [1]);
  assert.deepStrictEqual(lines('button.setTitle("SUBMIT", for: .highlighted)\n'), [1]);
  // A specific label, a localized string and a variable stay quiet.
  assert.deepStrictEqual(lines('button.setTitle("Submit order", for: .normal)\n'), []);
  assert.deepStrictEqual(lines('button.setTitle(NSLocalizedString("submit", comment: ""), for: .normal)\n'), []);
  assert.deepStrictEqual(lines("button.setTitle(title, for: .normal)\n"), []);
});

test("vague-button reads a UIButton.Configuration title (issue #846)", () => {
  const lines = (src) => scanSource(src, "CheckoutViewController.swift", { kind: "mobile" }).filter((f) => f.rule === "vague-button").map((f) => f.line);
  // The button's configuration, with or without the optional or the force unwrap.
  assert.deepStrictEqual(lines('payButton.configuration?.title = "Submit"\n'), [1]);
  assert.deepStrictEqual(lines('payButton.configuration!.title = "Submit"\n'), [1]);
  assert.deepStrictEqual(lines('payButton.configuration.title = "Submit"\n'), [1]);
  // A variable created from UIButton.Configuration.<style>() in the same file,
  // including when the variable itself is named `configuration` (issue #900).
  assert.deepStrictEqual(lines('var config = UIButton.Configuration.filled()\nconfig.title = "Submit"\nlet payButton = UIButton(configuration: config)\n'), [2]);
  assert.deepStrictEqual(lines('var configuration = UIButton.Configuration.filled()\nconfiguration.title = "Submit"\nlet payButton = UIButton(configuration: configuration)\n'), [2]);
  // A header label and a specific label stay quiet.
  assert.deepStrictEqual(lines('headerLabel.text = "Submit"\n'), []);
  assert.deepStrictEqual(lines('headerLabel.configuration?.title = "Submit"\n'), []);
  assert.deepStrictEqual(lines('var config = UIButton.Configuration.filled()\nconfig.title = "Save address"\n'), []);
  assert.deepStrictEqual(lines('var configuration = UIButton.Configuration.filled()\nconfiguration.title = "Save address"\n'), []);
});

test("vague-button reads an optional UIButton.Configuration (issue #979)", () => {
  const rulesFor = (src) => scanSource(src, "Pay.swift", { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('var config: UIButton.Configuration? = .filled()\nconfig?.title = "Submit"\n'), ["vague-button"]);
  assert.deepStrictEqual(rulesFor('var config: UIButton.Configuration! = .filled()\nconfig!.title = "Submit"\n'), ["vague-button"]);
  // A real title still stays quiet, and so does the plain declaration it already read.
  assert.deepStrictEqual(rulesFor('var config: UIButton.Configuration? = .filled()\nconfig?.title = "Save changes"\n'), []);
  assert.deepStrictEqual(rulesFor('var config: UIButton.Configuration = .filled()\nconfig.title = "Submit"\n'), ["vague-button"]);
});

test("vague-button reads a UIButton.Configuration declared with its type (issue #855)", () => {
  const lines = (src) => scanSource(src, "CheckoutViewController.swift", { kind: "mobile" }).filter((f) => f.rule === "vague-button").map((f) => f.line);
  // The type written once, the style in the short form, for var and let and every style.
  assert.deepStrictEqual(lines('var config: UIButton.Configuration = .filled()\nconfig.title = "Submit"\nlet payButton = UIButton(configuration: config)\n'), [2]);
  assert.deepStrictEqual(lines('let config: UIButton.Configuration = .plain()\nconfig.title = "Submit"\n'), [2]);
  assert.deepStrictEqual(lines('var config: UIButton.Configuration = .tinted()\nconfig.title = "Tap here"\n'), [2]);
  assert.deepStrictEqual(lines('var config: UIButton.Configuration = .borderedProminent()\nconfig.title = "Click here"\n'), [2]);
  assert.deepStrictEqual(lines('var config : UIButton.Configuration=.filled()\nconfig.title = "Submit"\n'), [2]);
  // The long form keeps working.
  assert.deepStrictEqual(lines('var config = UIButton.Configuration.filled()\nconfig.title = "Submit"\n'), [2]);
  // A specific title, a label and a variable of another type stay quiet.
  assert.deepStrictEqual(lines('var config: UIButton.Configuration = .filled()\nconfig.title = "Save address"\n'), []);
  assert.deepStrictEqual(lines('var config: UIButton.Configuration = .filled()\nheaderLabel.text = "Submit"\n'), []);
  assert.deepStrictEqual(lines('var config: Style = .filled()\nconfig.title = "Submit"\n'), []);
});

test("vague-button leaves .text assignments and Compose Text(text = ...) alone (issue #619)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "vague-button").map((f) => f.line);
  // A UILabel, an Android TextView and a Compose heading are plain text.
  assert.deepStrictEqual(lines('headerLabel.text = "Submit"\n', "Header.swift"), []);
  assert.deepStrictEqual(lines('binding.title.text = "Submit"\n', "Header.kt"), []);
  assert.deepStrictEqual(lines('Text(text = "Submit", style = MaterialTheme.typography.titleLarge)\n', "Header.kt"), []);
  assert.deepStrictEqual(lines('headerLabel?.text = "Submit"\n', "Header.swift"), []);
  assert.deepStrictEqual(lines('headerLabel!.text = "Submit"\n', "Header.swift"), []);
  assert.deepStrictEqual(lines('Text (text = "Submit")\n', "Header.kt"), []);
  // A button's own text and button props are still reported.
  assert.deepStrictEqual(lines('submitButton.text = "Submit"\n', "Form.kt"), [1]);
  assert.deepStrictEqual(lines('submitButton?.text = "Submit"\n', "Form.swift"), [1]);
  assert.deepStrictEqual(lines('Button(onClick = {}) { Text(text = "Submit") }\n', "Form.kt"), [1]);
  assert.deepStrictEqual(lines('<Button title="Submit" />\n', "Form.tsx"), [1]);
});

test("vague-button reads the value of a submit or button input (issue #145)", () => {
  const lines = (src, file = "form.html") => scanSource(src, file).filter((f) => f.rule === "vague-button").map((f) => f.line);
  assert.deepStrictEqual(lines('<form>\n  <input type="submit" value="Submit">\n</form>\n'), [2]);
  assert.deepStrictEqual(lines('<input value="Click here" type="button" />\n'), [1]);
  assert.deepStrictEqual(lines("<input type=submit value='Tap here'>\n"), [1]);
  assert.deepStrictEqual(lines('<input type="submit" value="Submit" />\n', "Form.tsx"), [1]);
  // Other inputs and options keep their value; a specific label is fine.
  assert.deepStrictEqual(lines('<input type="text" value="Submit">\n'), []);
  assert.deepStrictEqual(lines('<input value="Submit">\n'), []);
  assert.deepStrictEqual(lines('<select><option value="Submit">Send it</option></select>\n'), []);
  assert.deepStrictEqual(lines('<input type="submit" value="Save address">\n'), []);
  // An arrow-function prop before value does not end the tag.
  assert.deepStrictEqual(lines('<input type="submit" onClick={() => go()} value="Submit" />\n', "Form.tsx"), [1]);
  // data-value and data-type are not the label or the type.
  assert.deepStrictEqual(lines('<input type="submit" data-value="Submit" value="Send order">\n'), []);
  assert.deepStrictEqual(lines('<input data-type="submit" value="Submit">\n'), []);
  // A comparison in a JSX prop does not end the tag; the type must be exact.
  assert.deepStrictEqual(lines('<input type="submit" disabled={count > 0} value="Submit" />\n', "Form.tsx"), [1]);
  assert.deepStrictEqual(lines('<input type="button-group" value="Submit">\n'), []);
  assert.deepStrictEqual(lines('<input type="text" title="type=submit" value="Submit">\n'), []);
  assert.deepStrictEqual(lines("<input type=submit value=Submit>\n"), [1]);
  assert.deepStrictEqual(lines('<input type="submit" value={"Submit"} />\n', "Form.tsx"), [1]);
  // Only the whole value counts.
  assert.deepStrictEqual(lines('<input type="submit" value={"Submit" + " order"} />\n', "Form.tsx"), []);
  assert.deepStrictEqual(lines("<input type=submit value=Submit&nbsp;order>\n"), []);
  assert.deepStrictEqual(lines("<input type=submit value=Submit/order>\n"), []);
  assert.deepStrictEqual(lines("<input type=submit value=Submit/>\n"), [1]);
});

test("vague-button reports a submit input with no value at all (issue #709)", () => {
  const lines = (src, file = "signup.html") => scanSource(src, file).filter((f) => f.rule === "vague-button").map((f) => f.line);
  // With no value, the browser draws its own "Submit" label: the same vague button
  // as value="Submit", which #145 reads.
  assert.deepStrictEqual(lines('<form>\n  <input type="submit">\n</form>\n'), [2]);
  assert.deepStrictEqual(lines('<input type=submit />\n'), [1]);
  assert.deepStrictEqual(lines('<input type={"submit"} />\n', "Form.tsx"), [1]);
  assert.deepStrictEqual(lines('<input\n  className="btn"\n  type="submit"\n/>\n', "Form.tsx"), [1]);
  // A value that is written or bound, or a spread that may carry one, is not ours to judge.
  assert.deepStrictEqual(lines('<input type="submit" value="Save address">\n'), []);
  assert.deepStrictEqual(lines('<input type="submit" value={label} />\n', "Form.tsx"), []);
  assert.deepStrictEqual(lines('<input type="submit" :value="label" />\n', "Form.vue"), []);
  assert.deepStrictEqual(lines('<input type="submit" [value]="label" />\n', "form.component.html"), []);
  assert.deepStrictEqual(lines('<input type="submit" {...props} />\n', "Form.tsx"), []);
  assert.deepStrictEqual(lines('<input type="submit" value>\n'), []);
  // type="button" is drawn blank rather than "Submit", and other types are not buttons.
  assert.deepStrictEqual(lines('<input type="button">\n'), []);
  assert.deepStrictEqual(lines('<input type="text">\n'), []);
  // A type built from an expression is not a static submit, and may render a blank button.
  assert.deepStrictEqual(lines('<input type={"submit" === mode ? "submit" : "button"} />\n', "Form.tsx"), []);
  // Svelte's {value} shorthand and Vue's v-bind object can supply the label too.
  assert.deepStrictEqual(lines('<input type="submit" {value} />\n', "Form.svelte"), []);
  assert.deepStrictEqual(lines('<input type="submit" v-bind="{ value: label }" />\n', "Form.vue"), []);
  // Quoted text is not an attribute: a placeholder saying "value", or holding a spread, is neither.
  assert.deepStrictEqual(lines('<input type="submit" placeholder="value here">\n'), [1]);
  assert.deepStrictEqual(lines('<input type="submit" placeholder="{...props}">\n'), [1]);
  // data-value is not the value attribute, so the label the browser draws is still "Submit".
  assert.deepStrictEqual(lines('<input type="submit" data-value="Save address">\n'), [1]);
  assert.deepStrictEqual(lines('<input type="submit" value="Save address" data-value="Submit">\n'), []);
  assert.deepStrictEqual(lines('<input type="submit" placeholder="value here" />\n'), [1]);
  assert.deepStrictEqual(lines('<input type="submit" title="{...props}" />\n'), [1]);
  assert.deepStrictEqual(lines('<input type={"submit" === mode ? "submit" : "button"} />\n', "Form.tsx"), []);
  assert.deepStrictEqual(lines('<input type="submit" {value} />\n', "Form.svelte"), []);
  assert.deepStrictEqual(lines('<input type="submit" v-bind="{ value: \'Save address\' }" />\n', "Form.vue"), []);
  assert.deepStrictEqual(lines('<input type="submit" [attr.value]="label" />\n', "form.component.html"), []);
});

test("vague-button leaves a title tooltip on an HTML element alone (issue #779)", () => {
  const lines = (src, file = "AddressForm.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "vague-button").map((f) => f.line);
  // In HTML, title is a tooltip, so the label is the text or value
  assert.deepStrictEqual(lines('<form>\n  <input type="submit" value="Save address" title="Submit" />\n</form>\n'), []);
  assert.deepStrictEqual(lines('<form>\n  <button type="submit" title="Submit">Save address</button>\n</form>\n'), []);
  assert.deepStrictEqual(lines('<a href="/pricing" title="Click here">Read the pricing guide</a>\n'), []);
  assert.deepStrictEqual(lines('<button\n  onClick={() => save()}\n  title="Submit"\n>\n  Save address\n</button>\n'), []);
  // title is still the label on a component, in an options object and on a button property
  assert.deepStrictEqual(lines('<Button title="Submit" onPress={save} />\n'), [1]);
  assert.deepStrictEqual(lines('navigation.setOptions({ title: "Submit" });\n'), [1]);
  assert.deepStrictEqual(lines('saveButton.title = "Submit";\n'), [1]);
  assert.deepStrictEqual(lines('<button>Submit</button>\n'), [1]);
  assert.deepStrictEqual(lines('<input type="submit" value="Submit">\n'), [1]);
  assert.deepStrictEqual(lines('<button aria-label="Submit"><SendIcon /></button>\n'), [1]);
  // a vague text label still reports when the tooltip says the same
  assert.deepStrictEqual(lines('<button title="Submit">Submit</button>\n'), [1]);
  assert.deepStrictEqual(lines('<Button disabled={count <limit && ready} title="Submit" />\n'), [1]);
  assert.deepStrictEqual(lines('<button disabled={count < 1} title="Submit">Save address</button>\n'), []);
  assert.deepStrictEqual(lines('<div onClick={() => { buttons[0].title = "Submit"; }}>Save</div>\n'), [1]);
  assert.deepStrictEqual(lines('<Button label={`Submit`} onPress={save} />\n'), [1]);
  assert.deepStrictEqual(lines('navigation.setOptions({ title: `Click here` });\n'), [1]);
});

test("vague-button flags repeated vague link labels, counted per family (issue #407)", () => {
  const lines = (src, file = "Features.tsx") => scanSource(src, file).filter((f) => f.rule === "vague-button").map((f) => f.line);
  // The issue's repro: two "Learn more" plus one "Read more" are the same
  // tell, so all three flag.
  const repro = 'export const A = () => (\n  <>\n    <a href="/sync">Learn more</a>\n    <a href="/share">Learn more</a>\n    <a href="/export">Read more</a>\n  </>\n);\n';
  assert.deepStrictEqual(lines(repro), [3, 4, 5]);
  // Any two of the family flag, including two different labels: one
  // "Learn more" plus one unrelated "Details" flags both (family counting).
  assert.deepStrictEqual(lines('<a href="/a">Learn more</a>\n<a href="/b">Details</a>\n'), [1, 2]);
  assert.deepStrictEqual(lines('<a href="/a">See more</a>\n<button>More</button>\n'), [1, 2]);
  // A trailing arrow after the label still counts as the label (issue #824).
  assert.deepStrictEqual(lines('<a href="/a">Learn more →</a>\n<a href="/b">Learn more&rarr;</a>\n<a href="/c">Read more »</a>\n'), [1, 2, 3]);
  assert.deepStrictEqual(lines('<a href="/a">Read more &raquo;</a>\n<a href="/b">See more ›</a>\n'), [1, 2]);
  // A single vague label under a clear heading is fine.
  assert.deepStrictEqual(lines('<a href="/sync">Learn more</a>\n'), []);
  assert.deepStrictEqual(lines('<a href="/sync">Learn more →</a>\n'), []);
  assert.deepStrictEqual(lines('<a href="/export">Read more</a>\n'), []);
  // Two links with aria-label / aria-labelledby stay quiet.
  assert.deepStrictEqual(lines('<a href="/a" aria-label="Learn about sync">Learn more</a>\n<a href="/b" aria-label="Learn about sharing">Learn more</a>\n'), []);
  assert.deepStrictEqual(lines('<a href="/a" aria-labelledby="sync-heading">Learn more</a>\n<a href="/b" aria-labelledby="share-heading">Learn more</a>\n'), []);
  // Visually hidden text after the label gives the purpose, so it stays quiet.
  assert.deepStrictEqual(lines('<a href="/a">Learn more<span className="sr-only"> about sync</span></a>\n<a href="/b">Learn more<span className="sr-only"> about sharing</span></a>\n'), []);
  assert.deepStrictEqual(lines('<a href="/a">Learn more<span class="visually-hidden"> about sync</span></a>\n<a href="/b">Learn more</a>\n'), []);
  // Exempt occurrences do not count: one plain plus one exempt stays quiet.
  assert.deepStrictEqual(lines('<a href="/a" aria-label="Learn about sync">Learn more</a>\n<a href="/b">Learn more</a>\n'), []);
  assert.deepStrictEqual(lines('<a href="/a">Learn more<span className="sr-only"> about sync</span></a>\n<a href="/b">Read more</a>\n'), []);
});

test("vague-button reads Nuxt's <NuxtLink> and <nuxt-link> like <RouterLink> (issue #1102)", () => {
  const lines = (src) => scanSource(src, "Features.vue", { kind: "web" }).filter((f) => f.rule === "vague-button").map((f) => f.line);
  // The issue's repro: a repeated vague label and "Click here" in Nuxt's link.
  assert.deepStrictEqual(lines('<template>\n  <NuxtLink to="/sync">Learn more</NuxtLink>\n  <NuxtLink to="/share">Learn more</NuxtLink>\n</template>\n'), [2, 3]);
  assert.deepStrictEqual(lines('<template>\n  <nuxt-link to="/sync">Read more</nuxt-link>\n  <nuxt-link to="/share">Read more</nuxt-link>\n</template>\n'), [2, 3]);
  assert.deepStrictEqual(lines('<template>\n  <NuxtLink to="/signup">Click here</NuxtLink>\n</template>\n'), [2]);
  // The same links as <RouterLink> already report.
  assert.deepStrictEqual(lines('<template>\n  <RouterLink to="/sync">Learn more</RouterLink>\n  <RouterLink to="/share">Learn more</RouterLink>\n</template>\n'), [2, 3]);
  // A single "Learn more" in a NuxtLink stays quiet, and so does an aria-labelled pair.
  assert.deepStrictEqual(lines('<template>\n  <NuxtLink to="/sync">Learn more</NuxtLink>\n</template>\n'), []);
  assert.deepStrictEqual(lines('<template>\n  <NuxtLink to="/a" aria-label="Learn about sync">Learn more</NuxtLink>\n  <NuxtLink to="/b" aria-label="Learn about sharing">Learn more</NuxtLink>\n</template>\n'), []);
});

test("transition-all stops at the quote that ends a CSS-in-JS value", () => {
  // `all` in a later property of a style object is not part of the transition.
  const pointerEvents = 'const s = { transition: "opacity .2s", pointerEvents: "all" };\n';
  assert.deepStrictEqual(scanSource(pointerEvents, "a.tsx").map((f) => f.rule), []);
  const userSelect = 'const t = { transition: "opacity .2s", userSelect: "all" };\n';
  assert.deepStrictEqual(scanSource(userSelect, "a.tsx").map((f) => f.rule), []);
  // `all` inside the quoted transition value still counts.
  const quotedList = 'const u = { transition: "color .2s, all .3s" };\n';
  assert.deepStrictEqual(scanSource(quotedList, "a.tsx").map((f) => f.rule), ["transition-all"]);
  const singleQuoted = "const v = { transition: 'all .2s' };\n";
  assert.deepStrictEqual(scanSource(singleQuoted, "a.tsx").map((f) => f.rule), ["transition-all"]);
});

test("transition-all flags Tailwind's arbitrary transition-[all] and lists holding all (issue #978)", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[all] duration-300">Save address</button>;\n'), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[color,all] duration-300">Save address</button>;\n'), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="hover:transition-[all,opacity]">Save address</button>;\n'), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[opacity,transform] duration-300">Save address</button>;\n'), []);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[background-color] duration-300">Save address</button>;\n'), []);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[all-sorts] duration-300">Save address</button>;\n'), []);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition duration-300">Save address</button>;\n'), []);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[color,_all]">Save address</button>;\n'), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[opacity" title=",all]">Save address</button>;\n'), []);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[all,var(--props)]">Save address</button>;\n'), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="hover:transition-all">Save address</button>;\n'), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="my-transition-all transition-all-colors">Save address</button>;\n'), []);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[var(--props),all]">Save address</button>;\n'), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('export const A = () => <button className="transition-[var(--props)]">Save address</button>;\n'), []);
  const longItem = `transition-[--${"a".repeat(63)},all]`;
  assert.deepStrictEqual(rulesFor(`export const A = () => <button className="${longItem}">Save address</button>;\n`), ["transition-all"]);
  const manyItems = `transition-[${Array.from({ length: 16 }, (_, i) => `p${i}`).join(",")},all]`;
  assert.deepStrictEqual(rulesFor(`export const A = () => <button className="${manyItems}">Save address</button>;\n`), ["transition-all"]);
});

test("transition-all flags a shorthand that names no property, since it defaults to all", () => {
  const rulesFor = (src, file = "a.css") => scanSource(src, file).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor(".card {\n  transition: 0.3s ease;\n}\n"), ["transition-all"]);
  assert.deepStrictEqual(rulesFor(".card { transition: .2s; }\n"), ["transition-all"]);
  assert.deepStrictEqual(rulesFor(".card { transition: 200ms; }\n"), ["transition-all"]);
  assert.deepStrictEqual(rulesFor(".card { transition: ease-in-out 200ms; }\n"), ["transition-all"]);
  assert.deepStrictEqual(rulesFor(".card { transition: cubic-bezier(0.4, 0, 0.2, 1) .3s; }\n"), ["transition-all"]);
  assert.deepStrictEqual(rulesFor('const s = { transition: "0.3s ease" };\n', "a.tsx"), ["transition-all"]);
  // A named property, `none`, or a list of named properties stays quiet.
  assert.deepStrictEqual(rulesFor(".card { transition: opacity .2s ease; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card { transition: none; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card { transition: transform 200ms, opacity 200ms; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card { transition-duration: .3s; }\n"), []);
  assert.deepStrictEqual(rulesFor('const s = { transition: "opacity .2s", pointerEvents: "all" };\n', "a.tsx"), []);
  // A property may come after the duration or timing function, still naming it.
  assert.deepStrictEqual(rulesFor(".card { transition: .2s opacity; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card { transition: ease-in 200ms transform; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card { transition: 200ms ease-out 50ms color, 1s opacity; }\n"), []);
  // Duration plus delay with no property is still every property.
  assert.deepStrictEqual(rulesFor(".card { transition: .2s ease 0.1s; }\n"), ["transition-all"]);
});

test("transition-all flags transitionProperty: \"all\" in JS style objects, not named properties or longer words", () => {
  const lines = (src) => scanSource(src, "card.ts", { kind: "web" }).filter((f) => f.rule === "transition-all").map((f) => [f.line, f.severity]);
  // Issue #205: the repro.
  assert.deepStrictEqual(lines('export const card = {\n  transitionProperty: "all",\n  transitionDuration: "200ms",\n};\n'), [[2, "minor"]]);
  for (const quote of ["'", "`"]) {
    assert.deepStrictEqual(lines(`const s = { transitionProperty: ${quote}all${quote} };\n`).map(([line]) => line), [1], quote);
  }
  assert.deepStrictEqual(lines('const s = { transitionProperty: "opacity, transform" };\n'), []);
  assert.deepStrictEqual(lines('const s = { transitionProperty: "color, all" };\n').map(([line]) => line), [1]);
  assert.deepStrictEqual(lines('const s = { transitionProperty: "allowed" };\n'), []);
  assert.deepStrictEqual(lines('const s = { transitionProperty: "opacity", pointerEvents: "all" };\n'), []);
  assert.deepStrictEqual(lines('const s = { "transitionProperty": "all" };\n').map(([line]) => line), [1]);
  assert.deepStrictEqual(lines('const s = { "transition": "all 0.2s" };\n').map(([line]) => line), [1]);
  assert.deepStrictEqual(lines('const s = { "transition": "0.2s ease" };\n').map(([line]) => line), [1]);
  assert.deepStrictEqual(scanSource(".a { -webkit-transition: all 0.3s; }\n", "a.css").filter((f) => f.rule === "transition-all").map((f) => f.line), [1]);
});

test("transition-all flags MUI's transitions.create(\"all\"), [\"all\"], and create() with no properties (issue #650)", () => {
  const lines = (src, file = "Card.tsx") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "transition-all").map((f) => f.line);

  for (const src of [
    'const Card = styled(Paper)(({ theme }) => ({\n  transition: theme.transitions.create("all"),\n}));\n',
    "const Card = styled(Paper)(({ theme }) => ({\n  transition: theme.transitions.create('all', { duration: 300 }),\n}));\n",
    'const Card = styled(Paper)(({ theme }) => ({\n  transition: theme.transitions.create(["all"]),\n}));\n',
    'const Card = styled(Paper)(({ theme }) => ({\n  transition: theme.transitions.create(["opacity", "all"], { duration: 200 }),\n}));\n',
    'const Card = styled(Paper)(({ theme }) => ({\n  transition: theme.transitions.create(),\n}));\n',
    'const { transitions } = useTheme();\nconst t = transitions.create(["all", "transform"]);\n',
    'const Card = styled(Paper)(({ theme }) => ({\n  transition: theme.transitions\n    .create("all"),\n}));\n',
  ]) {
    assert.deepStrictEqual(lines(src), [2], src);
  }

  // Only the first use in a file is reported.
  assert.deepStrictEqual(
    lines('const a = theme.transitions.create("all");\nconst b = theme.transitions.create();\n'),
    [1],
  );

  // Near misses stay quiet.
  assert.deepStrictEqual(lines(':root { --card-transition: all 0.2s; }\n', "a.css"), []);
  for (const src of [
    'const t = theme.transitions.create("opacity");\n',
    'const t = theme.transitions.create(["transform", "box-shadow"], { duration: 200 });\n',
    'const t = theme.transitions.create("all-in-one");\n',
    'const t = theme.transitions.create(["all-in-one"]);\n',
    'const t = theme.transitions.create(["opacity"], { easing: "all" });\n',
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("transition-all flags a JSX transition prop set to all, not a named property list", () => {
  const lines = (src, file = "Card.tsx") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "transition-all").map((f) => f.line);

  // Chakra and Theme UI pass CSS straight through the transition prop, so
  // transition="all 0.2s" animates every property just like the stylesheet form.
  for (const src of [
    '<Box transition="all 0.2s ease">x</Box>\n',
    "<Box transition='all 200ms'>x</Box>\n",
    '<Box transitionProperty="all">x</Box>\n',
    '<Card transition="opacity 200ms, all 300ms">x</Card>\n',
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }

  // A named property list stays quiet, and a Motion transition object is not a CSS value.
  for (const src of [
    '<Button transition="colors 200ms">x</Button>\n',
    '<Button transition="transform 200ms, box-shadow 200ms">x</Button>\n',
    '<Box transitionProperty="transform">x</Box>\n',
    "<motion.div transition={{ duration: 0.2 }}>x</motion.div>\n",
    '<Box transition="all-in-one 200ms">x</Box>\n',
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("transition-all flags el.style.transition = \"all ...\" with spaces around the = (issue #1094)", () => {
  const lines = (src) =>
    scanSource(src, "menu.js", { kind: "web" }).filter((f) => f.rule === "transition-all").map((f) => f.line);

  // Plain JavaScript usually sets the style with a space on each side of =;
  // the result must not depend on that formatting.
  for (const src of [
    'menu.style.transition = "all 0.3s ease";\n',
    "panel.style.transitionProperty = 'all';\n",
    'menu.style.transition="all 0.3s ease";\n',
    'menu.style.transition  =  `all 200ms`;\n',
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }

  // A named property stays quiet with any spacing.
  for (const src of [
    'menu.style.transition = "opacity 0.3s ease";\n',
    "panel.style.transitionProperty = 'transform';\n",
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("reduced-motion reads the reduced-motion hooks of Chakra UI, VueUse and Svelte (issue #1096)", () => {
  const rm = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  const chakra = 'import { usePrefersReducedMotion } from "@chakra-ui/react";\nexport function Hero() {\n  const reduce = usePrefersReducedMotion();\n  return <div className={reduce ? "" : "animate-bounce"} />;\n}\n';
  const vue = "<script setup>\nimport { usePreferredReducedMotion } from \"@vueuse/core\";\nconst motion = usePreferredReducedMotion();\n</script>\n<template><div :class=\"motion === 'reduce' ? '' : 'animate-bounce'\"></div></template>\n";
  const svelte = '<script>\n  import { prefersReducedMotion } from "svelte/motion";\n</script>\n<div class={prefersReducedMotion.current ? "" : "animate-bounce"}></div>\n';
  assert.deepStrictEqual(rm(chakra, "Hero.tsx"), []);
  assert.deepStrictEqual(rm(vue, "Hero.vue"), []);
  assert.deepStrictEqual(rm(svelte, "Hero.svelte"), []);
  // Built-in Svelte transitions need the same fallback (issue #1369).
  assert.deepStrictEqual(rm('<div transition:fly={{ y: 40 }}>Saved</div>', "Toast.svelte"), [1]);
  assert.deepStrictEqual(rm('<section in:slide out:scale>Details</section>', "Panel.svelte"), [1]);
  assert.deepStrictEqual(rm('<div transition:fly={{ y: prefersReducedMotion.current ? 0 : 40 }}>Saved</div>', "Toast.svelte"), []);
  assert.deepStrictEqual(rm('<div transition:fade>Saved</div>\n<style>\n@media (prefers-reduced-motion: reduce) { div { opacity: 1; } }\n</style>\n', "Guarded.svelte"), []);
  assert.deepStrictEqual(rm('<div on:fade={handleFade} class:fly={visible} title=" transition:fly">Saved</div>', "Toast.svelte"), []);
  // The names only count as code: in a comment or a string they guard nothing.
  assert.deepStrictEqual(rm('// TODO: usePrefersReducedMotion()\nexport const Hero = () => <div className="animate-bounce" />;\n', "Hero.tsx"), [2]);
  assert.deepStrictEqual(rm('const note = "prefersReducedMotion.current";\nexport const Hero = () => <div className="animate-bounce" />;\n', "Hero.tsx"), [2]);
  // Existing cases: Framer Motion's hook is read, and an unguarded bounce reports.
  assert.deepStrictEqual(rm('import { useReducedMotion } from "framer-motion";\nexport function Hero() {\n  const reduce = useReducedMotion();\n  return <div className={reduce ? "" : "animate-bounce"} />;\n}\n', "Hero.tsx"), []);
  assert.deepStrictEqual(rm('export const Hero = () => <div className="animate-bounce" />;\n', "Hero.tsx"), [1]);
});

test("reduced-motion flags animations with no prefers-reduced-motion fallback (issue #72)", () => {
  // Only the reduced-motion rule: decorative-pulse (#383) reports bounce whether or not it is guarded.
  const reducedOnly = (src, file) => scanSource(src, file).filter((f) => f.rule === "reduced-motion");
  // The issue's exact repro: a @keyframes animation with no fallback.
  const repro = ".badge { animation: bounce 1s infinite; }\n@keyframes bounce { 50% { transform: translateY(-4px); } }\n";
  // The looping bounce is also decorative-pulse (#383); reduced-motion still reports once.
  assert.deepStrictEqual(scanSource(repro, "a.css").map((f) => f.rule), ["decorative-pulse", "reduced-motion"]);
  // Reported once per file: the @keyframes block is not a second finding.
  assert.strictEqual(scanSource(repro, "a.css").filter((f) => f.rule === "reduced-motion").length, 1);
  // A @keyframes block on its own counts too.
  assert.deepStrictEqual(scanSource("@keyframes fade { from { opacity: 0; } }\n", "a.css").map((f) => f.rule), ["reduced-motion"]);
  // CSS custom properties are not animation declarations.
  assert.deepStrictEqual(scanSource(":root { --card-animation: fadeIn 0.3s; --card-animation-name: fadeIn; animation-duration: 0.3s; }\n", "a.css"), []);
  assert.deepStrictEqual(scanSource('<div data-style="animation-name: fade; animation-duration: 1s;" />\n', "a.html"), []);
  assert.deepStrictEqual(scanSource(".spinner { --spinner-animation: spin 1s linear; --spinner-animation-name: spin; }\n", "a.css"), []);
  // A prefers-reduced-motion fallback anywhere in the file silences it.
  const guarded = "@media (prefers-reduced-motion: reduce) { .badge { animation: none; } }\n" + repro;
  assert.deepStrictEqual(scanSource(guarded, "a.css").map((f) => f.rule), ["decorative-pulse"]);
  // Tailwind: an unguarded animate-* class counts.
  assert.deepStrictEqual(scanSource('<div className="animate-bounce" />', "a.tsx").map((f) => f.rule), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(scanSource('<div className="animate-ping" />', "a.tsx").map((f) => f.rule), ["decorative-pulse", "reduced-motion"]);
  // A motion-reduce: variant on the same element silences reduced-motion; the bounce is still decoration (#383).
  assert.deepStrictEqual(scanSource('<div className="motion-reduce:animate-none animate-bounce" />', "a.tsx").map((f) => f.rule), ["decorative-pulse"]);
  // animate-spin is a spinner, and skeleton pulses are loading states.
  assert.deepStrictEqual(scanSource('<div className="animate-spin" />', "a.tsx"), []);
  assert.deepStrictEqual(scanSource('<div className="h-4 w-32 animate-pulse rounded bg-zinc-200" />', "a.tsx"), []);
  // A non-skeleton pulse still counts (and still trips decorative-pulse).
  assert.deepStrictEqual(scanSource('<span className="animate-pulse bg-emerald-400" />', "a.tsx").map((f) => f.rule), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(scanSource('<span className="my-animate-pulse animate-pulse-slow" />', "a.tsx").filter((f) => f.rule === "decorative-pulse"), []);
  // Svelte class:animate-* and Angular [class.animate-*] count too (#1652).
  assert.deepStrictEqual(reducedOnly('<div class:animate-wiggle={failed} class="rounded-lg bg-white p-4">Saved</div>\n', "Toast.svelte").map((f) => f.line), [1]);
  assert.deepStrictEqual(reducedOnly('<div [class.animate-wiggle]="failed" class="rounded-lg bg-white p-4">Saved</div>\n', "toast.component.html").map((f) => f.line), [1]);
  assert.deepStrictEqual(reducedOnly('<div class:animate-spin={loading} />\n<div class:animate-none={paused} />\n', "Spinner.svelte"), []);
  assert.deepStrictEqual(reducedOnly('<div class:animate-wiggle={failed} />\n<style>@media (prefers-reduced-motion: reduce) { div { animation: none; } }</style>\n', "Toast.svelte"), []);
  // Tailwind v4 CSS theme variables: --animate-bounce counts, --animate-spin and unrelated vars stay quiet.
  assert.deepStrictEqual(reducedOnly(".scrollHint { animation: var(--animate-bounce); }\n", "Hero.module.css").map((f) => f.line), [1]);
  assert.deepStrictEqual(reducedOnly(".icon { animation: var(--animate-spin); }\n", "Spinner.module.css"), []);
  assert.deepStrictEqual(reducedOnly(".icon { animation: var(--animate-none); }\n", "None.module.css"), []);
  assert.deepStrictEqual(reducedOnly(".icon { animation: var(--my-anim); }\n", "Other.module.css"), []);
  assert.deepStrictEqual(reducedOnly(".spinner { animation: var(--animate-pulse); }\n", "Loader.module.css"), []);
  assert.deepStrictEqual(reducedOnly("@media (prefers-reduced-motion: reduce) { .scrollHint { animation: none; } }\n.scrollHint { animation: var(--animate-bounce); }\n", "Hero.module.css"), []);
  // A plain transition is not an animation.
  assert.deepStrictEqual(scanSource(".b { transition: color .2s; }\n", "a.css"), []);
  assert.deepStrictEqual(scanSource(".modal { animation: none; }\n", "a.css"), []);
  assert.deepStrictEqual(scanSource('<Stack.Screen options={{ animation: "slide_from_right" }} />\n', "a.tsx"), []);
  assert.deepStrictEqual(scanSource("const options = { animation: false };\n", "a.ts"), []);
  assert.deepStrictEqual(scanSource('const Badge = styled.span`animation: ${bounce} 1s infinite;`;\n', "a.tsx").map((f) => f.rule), ["reduced-motion"]);
  assert.deepStrictEqual(scanSource('<div style={{ "animation": "fade 0.3s ease" }} />\n', "a.tsx").map((f) => f.rule), ["reduced-motion"]);
  assert.deepStrictEqual(scanSource(".a { -webkit-animation: spin 1s linear infinite; }\n", "a.css").map((f) => f.rule), ["reduced-motion"]);
  // JS reduced-motion guards (framer-motion, Reanimated, React Native) silence it.
  assert.deepStrictEqual(
    reducedOnly('import { useReducedMotion } from "framer-motion";\nexport function Hero() { const r = useReducedMotion(); return <div className={r ? "" : "animate-bounce"} />; }\n', "Hero.tsx"),
    [],
  );
  assert.deepStrictEqual(
    reducedOnly('import { useReducedMotionConfig, ReduceMotion } from "react-native-reanimated";\nexport function Card() { const r = useReducedMotionConfig(); return <div className="animate-bounce" />; }\n', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    reducedOnly('const mode = ReduceMotion.System;\nexport const X = () => <div className="animate-bounce" />;\n', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    reducedOnly('AccessibilityInfo.isReduceMotionEnabled().then(setReduce);\nexport const X = () => <div className="animate-bounce" />;\n', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    reducedOnly('AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);\nexport const X = () => <div className="animate-bounce" />;\n', "Card.tsx"),
    [],
  );
  // Comments or strings mentioning useReducedMotion do not count as a fallback.
  assert.deepStrictEqual(
    reducedOnly('// useReducedMotion()\nconst label = "useReducedMotion()";\nexport const X = () => <div className="animate-bounce" />;\n', "Hero.tsx").map((f) => f.rule),
    ["reduced-motion"],
  );
});

test("reduced-motion reads a Tailwind @apply animation in a stylesheet", () => {
  const rulesFor = (src, file = "app.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  assert.deepStrictEqual(rulesFor(".badge {\n  @apply animate-bounce;\n}\n"), [2]);
  assert.deepStrictEqual(rulesFor(".badge {\n  @apply animate-[fadeIn_0.5s];\n}\n"), [2]);
  // A variant pair, a spinner and a skeleton are covered by the same carve-outs as a class string.
  assert.deepStrictEqual(rulesFor(".badge {\n  @apply animate-bounce motion-reduce:animate-none;\n}\n"), []);
  assert.deepStrictEqual(rulesFor(".spinner {\n  @apply animate-spin;\n}\n"), []);
  assert.deepStrictEqual(rulesFor(".a {\n  @apply animate-pulse bg-gray-200;\n}\n"), []);
  assert.deepStrictEqual(rulesFor(".a {\n  @apply transition-all;\n}\n"), []);
});

test("reduced-motion skips hyphenated names, CSS variables, paths and filenames around Tailwind animate tokens", () => {
  const lines = (src, file = "a.tsx") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  // Hyphenated custom classes, package/attribute names, CSS custom properties, URL paths and filenames are not Tailwind animate-* classes.
  assert.deepStrictEqual(lines('import AnimateHeight from "react-animate-height";\n'), []);
  assert.deepStrictEqual(lines('el.style.setProperty("--animate-duration", "200ms");\n', "a.ts"), []);
  assert.deepStrictEqual(lines('<div style={{ "--animate-fade": "fade 0.3s ease" }} />\n'), []);
  assert.deepStrictEqual(lines('<div style={{ transitionDuration: "var(--animate-duration)" }} />\n'), []);
  assert.deepStrictEqual(lines('const el = document.querySelector("[data-animate-in]");\n', "a.ts"), []);
  assert.deepStrictEqual(lines('<div className="btn-animate-fade" />\n'), []);
  assert.deepStrictEqual(lines('<a href="/docs/animate-on-scroll">Scroll docs</a>\n'), []);
  assert.deepStrictEqual(lines('<a href="animate-on-scroll/guide">Scroll guide</a>\n'), []);
  assert.deepStrictEqual(lines('<img src="animate-hero.svg" alt="Hero" />\n'), []);
  assert.deepStrictEqual(lines('<div className="card-animate-in animate-pulse rounded bg-zinc-200" />\n'), []);
  assert.deepStrictEqual(lines(".btn { @apply btn-animate-fade; }\n", "app.css"), []);
  // Real Tailwind animate-* classes beside those tokens and stacked variants still report.
  assert.deepStrictEqual(lines('<div className="btn-animate-fade animate-bounce" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="hover:animate-pulse bg-emerald-400" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="group-hover/card:!animate-bounce" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="animate-bounce!" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="animate-[fadeIn_0.5s]" />\n'), [1]);
  assert.deepStrictEqual(lines('<div style={{ animation: "var(--animate-bounce)" }} />\n'), [1]);
  assert.deepStrictEqual(lines(".btn { @apply btn-animate-fade animate-bounce; }\n", "app.css"), [1]);
  // Hyphenated motion-* tokens do not count as Tailwind motion-safe:/motion-reduce: guards, while stacked variants still do.
  assert.deepStrictEqual(lines('<div className="btn-motion-reduce:foo animate-bounce" />\n'), [1]);
  assert.deepStrictEqual(lines('const c = cn("animate-bounce", "btn-motion-reduce:foo");\n'), [1]);
  assert.deepStrictEqual(lines(".btn { @apply btn-motion-reduce:foo animate-bounce; }\n", "app.css"), [1]);
  assert.deepStrictEqual(lines('<div className="sm:motion-reduce:animate-none animate-bounce" />\n'), []);
  assert.deepStrictEqual(lines('const c = cn("animate-bounce", "dark:motion-safe:animate-bounce");\n'), []);
  assert.deepStrictEqual(lines(".btn { @apply animate-bounce sm:motion-reduce:animate-none; }\n", "app.css"), []);
});

test("reduced-motion leaves plain CSS spinners alone like animate-spin (issue #580)", () => {
  const rules = (src, file) => scanSource(src, file).map((f) => f.rule);
  const reduced = (src, file) => scanSource(src, file).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  // Issue repro: a CSS spinner matches Tailwind animate-spin (quiet); a bounce badge still flags.
  const spinner = ".spinner { animation: spin 1s linear infinite; }\n@keyframes spin { to { transform: rotate(360deg); } }\n";
  assert.deepStrictEqual(rules(spinner, "spinner.css"), []);
  assert.deepStrictEqual(rules('<div className="h-4 w-4 animate-spin rounded-full border-2" />\n', "Spinner.tsx"), []);
  const badge = ".badge { animation: bounce 1s infinite; }\n@keyframes bounce { 50% { transform: translateY(-4px); } }\n";
  assert.deepStrictEqual(rules(badge, "badge.css"), ["decorative-pulse", "reduced-motion"]);
  // Other loading selectors and their keyframes stay quiet too.
  assert.deepStrictEqual(rules(".loader { animation: spin 1s linear infinite; }\n@keyframes spin { to { transform: rotate(360deg); } }\n", "a.css"), []);
  assert.deepStrictEqual(rules(".loading-dots { animation: loading 1s infinite; }\n@keyframes loading { 50% { opacity: 0.4; } }\n", "a.css"), []);
  assert.deepStrictEqual(rules(".skeleton { animation: shimmer 1.2s linear infinite; }\n@keyframes shimmer { to { background-position: -200% 0; } }\n", "a.css"), []);
  // A spinner plus another animation still reports once, at the other animation.
  assert.deepStrictEqual(reduced(`${spinner}${badge}`, "mixed.css"), [3]);
  // Near misses: selector is not a loader, or the selector list mixes in a non-loading member.
  assert.deepStrictEqual(reduced(".card { animation: spin-in 0.3s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(reduced(".spinner, .card { animation: spin 1s linear infinite; }\n", "a.css"), [1]);
});

test("reduced-motion reads a rule nested inside a loading selector as the loader", () => {
  const reduced = (src, file = "Spinner.scss") => scanSource(src, file).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  const keyframes = "@keyframes rotate {\n  100% { transform: rotate(360deg); }\n}\n";
  assert.deepStrictEqual(reduced(`.app {\n  .Spinner {\n    svg { animation: rotate 1.6s linear infinite; }\n  }\n}\n${keyframes}`), []);
  assert.deepStrictEqual(reduced(`.passkey-loader {\n  svg {\n    animation: rotate 2s infinite linear;\n  }\n}\n${keyframes}`), []);
  assert.deepStrictEqual(reduced(`.spinner {\n  &__icon { animation: rotate 1s linear infinite; }\n}\n${keyframes}`), []);
  // a nested rule under a plain parent still reports, and so does a sibling of the loader
  assert.deepStrictEqual(reduced(`.card {\n  svg { animation: rotate 1s linear infinite; }\n}\n${keyframes}`), [2]);
  assert.deepStrictEqual(reduced(`.app {\n  .spinner svg { animation: rotate 1s infinite; }\n  .card { animation: rotate 1s infinite; }\n}\n${keyframes}`), [3]);
});

test("reduced-motion reads an animation written with the animation-name longhand (issue #783)", () => {
  const reduced = (src, file) => scanSource(src, file).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  // Issue repro: the longhands set a looping animation and stay quiet.
  const longhand = ".hero-badge {\n  animation-name: float;\n  animation-duration: 3s;\n  animation-iteration-count: infinite;\n}\n";
  assert.deepStrictEqual(reduced(longhand, "hero.css"), [2]);
  assert.deepStrictEqual(reduced(`<style>\n${longhand}</style>\n`, "hero.html"), [3]);
  // Quiet: no name, no duration, a zero duration, and a spinner name.
  assert.deepStrictEqual(reduced(".hero-badge {\n  animation-name: none;\n  animation-duration: 3s;\n}\n", "a.css"), []);
  assert.deepStrictEqual(reduced(".hero-badge {\n  animation-name: float;\n}\n", "a.css"), []);
  assert.deepStrictEqual(reduced(".hero-badge {\n  animation-name: float;\n  animation-duration: 0s;\n}\n", "a.css"), []);
  assert.deepStrictEqual(reduced(".spinner {\n  animation-name: spin;\n  animation-duration: 1s;\n}\n", "a.css"), []);
  assert.deepStrictEqual(reduced(".card {\n  animation-name: float;\n  .child { animation-duration: 3s; }\n}\n", "a.scss"), []);
  assert.deepStrictEqual(reduced(".card {\n  .child { color: red; }\n  animation-duration: 3s;\n  animation-name: float;\n}\n", "a.scss"), [4]);
  assert.deepStrictEqual(reduced(".hero-badge {\n  animation-name: float, bob;\n  animation-duration: 0s, 1s;\n}\n", "a.css"), [2]);
  assert.deepStrictEqual(reduced(".hero-badge {\n  animation-name:\n    float;\n  animation-duration: 3s;\n}\n", "a.css"), [2]);
  // A prefers-reduced-motion fallback anywhere in the file silences it, and only one finding is reported.
  assert.deepStrictEqual(reduced(`@media (prefers-reduced-motion: reduce) { .hero-badge { animation: none; } }\n${longhand}`, "hero.css"), []);
  assert.deepStrictEqual(reduced(`${longhand}.other {\n  animation-name: bob;\n  animation-duration: 2s;\n}\n`, "hero.css"), [2]);
});

test("reduced-motion longhands match exact properties and paired list items (issue #820)", () => {
  const reduced = (src, file = "a.css") => scanSource(src, file).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  assert.deepStrictEqual(reduced(".hero { --animation-name: float; --animation-duration: 1s; }"), []);
  assert.deepStrictEqual(reduced(".hero { animation-name: float; --animation-duration: 1s; }"), []);
  assert.deepStrictEqual(reduced(".hero { --animation-name: float; animation-duration: 1s; }"), []);
  assert.deepStrictEqual(reduced(".hero { animation-name: none, float; animation-duration: 1s; }"), [1]);
  assert.deepStrictEqual(reduced(".hero { animation-name: none-float; animation-duration: 1s; }"), [1]);
  // Extra duration items are ignored after the last animation name.
  assert.deepStrictEqual(reduced(".hero { animation-name: float; animation-duration: 0s, 1s; }"), []);
  // The shorter duration list repeats to pair with the remaining names.
  assert.deepStrictEqual(reduced(".hero { animation-name: float, bob; animation-duration: 1s; }"), [1]);
  assert.deepStrictEqual(reduced(".hero { animation-name: float; animation-duration: .0s; }"), []);
  assert.deepStrictEqual(reduced('<div style="animation-name: float; animation-duration: 1s">x</div>\n', "a.html"), [1]);
  assert.deepStrictEqual(reduced("<div style='animation-name: float; animation-duration: 0s'>x</div>\n", "a.html"), []);
  assert.deepStrictEqual(reduced('<div style="animation-name: float">x</div>\n<p style="animation-duration: 1s">y</p>\n', "a.html"), []);
});

test("reduced-motion reads a motion variant in another string of the same cn() call (issue #655)", () => {
  const motionLines = (src) => scanSource(src, "Hint.tsx", { kind: "web" }).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  assert.deepStrictEqual(motionLines('<div className={cn("animate-bounce", "motion-reduce:animate-none")}>Scroll</div>\n'), []);
  assert.deepStrictEqual(motionLines('<div className={cn("animate-bounce", className, "motion-reduce:animate-none")}>Scroll</div>\n'), []);
  assert.deepStrictEqual(motionLines('<div className={cn("animate-bounce", clsx(active && "motion-safe:animate-pulse"))}>Scroll</div>\n'), []);
  assert.deepStrictEqual(motionLines('<div className={cn(clsx("animate-bounce"), "motion-reduce:animate-none")}>Scroll</div>\n'), []);

  assert.deepStrictEqual(motionLines('<div className={cn("animate-bounce", "text-sm")}>Scroll</div>\n'), [1]);
  assert.deepStrictEqual(motionLines('<div className={cn("animate-bounce")} /><p className={cn("motion-reduce:hidden")}>Scroll</p>\n'), [1]);
});

test("reduced-motion reads animation timing modifiers as part of the animation, not one of their own", () => {
  const reduced = (src, file = "a.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "reduced-motion").length;
  assert.strictEqual(reduced('<span class="animate-spin animate-duration-[2.5s]" />\n'), 0);
  assert.strictEqual(reduced('<span class="animate-spin animate-delay-100 animate-ease-in animate-fill-forwards" />\n'), 0);
  assert.strictEqual(reduced('<span class="animate-spin animate-iteration-count-infinite" />\n'), 0);
  // a real animation next to a modifier still reports, and so does a keyframe whose name only starts alike
  assert.strictEqual(reduced('<span class="animate-shake-x animate-delay-100" />\n'), 1);
  assert.strictEqual(reduced('<span class="animate-fill-up" />\n'), 1);
  assert.strictEqual(reduced('<span class="animate-durationbar" />\n'), 1);
  for(const name of ["duration-reveal", "duration-3d", "direction-normalize", "fill-forwards-in", "play-running-x"]) {
    assert.strictEqual(reduced(`<span class="animate-${name}" />\n`), 1, name);
  }

  assert.strictEqual(reduced('<span class="animate-spin animate-direction-alternate-reverse animate-ease-in-out" />\n'), 0);
});

test("reduced-motion covers a CSS spinner written with animation-name (issue #625)", () => {
  const reduced = (src, file) => scanSource(src, file).filter((f) => f.rule === "reduced-motion").map((f) => f.line);
  // Issue repro: the longhand names a spinner's keyframes and stays quiet; `none` does not claim them.
  const spin = `.spinner {
  animation-name: spin;
  animation-duration: 1s;
  animation-iteration-count: infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
`;
  const none = `.spinner {
  animation-name: none;
  animation-duration: 1s;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
`;
  assert.deepStrictEqual(reduced(spin, "a.css"), []);
  assert.deepStrictEqual(reduced(none, "a.css"), [5]);
  // A quoted name and a comma list both attach the keyframes to the spinner.
  const quoted = `.spinner {
  animation-name: "spin";
  animation-duration: 1s;
  animation-iteration-count: infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
`;
  const list = `.spinner {
  animation-name: spin, fade;
  animation-duration: 1s;
  animation-iteration-count: infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
@keyframes fade {
  to { opacity: 0.4; }
}
`;
  assert.deepStrictEqual(reduced(quoted, "a.css"), []);
  assert.deepStrictEqual(reduced(list, "a.css"), []);
});

test("slop-gradient reads Android #AARRGGBB colors", () => {
  const src = '<gradient android:startColor="#FF7C3AED" android:endColor="#FFEC4899"/>\n';
  assert.deepStrictEqual(scanSource(src, "bg.xml").map((f) => f.rule), ["slop-gradient"]);
  const rgb = '<gradient android:startColor="#7C3AED" android:endColor="#EC4899"/>\n';
  assert.deepStrictEqual(scanSource(rgb, "bg.xml").map((f) => f.rule), ["slop-gradient"]);
  const scrim = ".hero { background: linear-gradient(to bottom, transparent, #000000CC); }\n";
  assert.deepStrictEqual(scanSource(scrim, "a.css"), []);
});

test("slop-gradient reads Tailwind arbitrary hex stops (issue #143)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  assert.deepStrictEqual(lines('<div class="bg-gradient-to-r from-[#7c3aed] to-[#db2777] p-8">Hello</div>\n', "Hero.html"), [1]);
  assert.deepStrictEqual(lines('<div className="bg-linear-to-r from-[#8b5cf6] via-[#a855f7] to-[#ec4899]" />\n', "Hero.tsx"), [1]);
  // One purple stop is enough, as with named stops.
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-b from-[#0ea5e9] to-[#7c3aed]" />\n', "Hero.tsx"), [1]);
  // A gradient with no purple or pink stop stays quiet.
  assert.deepStrictEqual(lines('<div class="bg-gradient-to-r from-[#0ea5e9] to-[#22c55e] p-8">Hello</div>\n', "Hero.html"), []);
  // Stops in another string of the same cn(...) call count; another call's do not.
  assert.deepStrictEqual(lines('<div className={cn("bg-gradient-to-r", "from-[#7c3aed] to-[#db2777]")} />\n', "Hero.tsx"), [1]);
  assert.deepStrictEqual(lines('<div className={clsx("bg-gradient-to-r", active && "from-violet-600", "to-pink-500")} />\n', "Hero.tsx"), [1]);
  assert.deepStrictEqual(lines('<div className={cn("bg-gradient-to-r", "from-sky-500 to-cyan-500")} />\n', "Hero.tsx"), []);
  assert.deepStrictEqual(lines('const a = cn("bg-gradient-to-r from-sky-500 to-cyan-500");\nconst b = cn("from-violet-600");\n', "Hero.tsx"), []);
  // A nested class call does not hide the outer call's stops.
  assert.deepStrictEqual(lines('<div className={cn("from-violet-600", clsx("bg-gradient-to-r", "to-cyan-500"))} />\n', "Hero.tsx"), [1]);
  // A parenthesis inside a quoted class is not part of the call's own brackets.
  assert.deepStrictEqual(lines('const a = cn("before:content-[\'(\']", "bg-gradient-to-r from-sky-500 to-cyan-500");\nconst b = cn("from-violet-600");\n', "Hero.tsx"), []);
  assert.deepStrictEqual(lines('<div className={cn("after:content-[\')\']", "bg-gradient-to-r", "from-[#7c3aed]")} />\n', "Hero.tsx"), [1]);
  // A purple outside a gradient class string is not a stop.
  assert.deepStrictEqual(lines('<div class="bg-[#7c3aed] text-white">Hello</div>\n', "Hero.html"), []);
});

test("slop-gradient reads Tailwind arbitrary rgb() and hsl() stops (issue #173)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  assert.deepStrictEqual(lines('<div class="bg-gradient-to-r from-[rgb(124,58,237)] to-[rgb(219,39,119)] p-8">Hello</div>\n', "Hero.html"), [1]);
  assert.deepStrictEqual(lines('<div className="bg-linear-to-r from-[hsl(262,83%,58%)] to-[hsl(330,81%,60%)]" />\n', "Hero.tsx"), [1]);
  // Tailwind writes spaces as underscores
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-[rgb(124_58_237)] to-[rgb(219_39_119)]" />\n', "Hero.tsx"), [1]);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-[hsl(262_83%_58%)] to-[hsl(330_81%_60%)]" />\n', "Hero.tsx"), [1]);
  // via stop
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-sky-500 via-[rgb(124,58,237)] to-cyan-500" />\n', "Hero.tsx"), [1]);
  // Non-slop arbitrary rgb stays quiet
  assert.deepStrictEqual(lines('<div class="bg-gradient-to-r from-[rgb(14,165,233)] to-[rgb(34,197,94)] p-8">Hello</div>\n', "Hero.html"), []);
  assert.deepStrictEqual(lines('<div class="bg-gradient-to-r from-[rgb(14_165_233)] to-[rgb(34_197_94)] p-8">Hello</div>\n', "Hero.html"), []);
  assert.deepStrictEqual(lines('<div className="bg-linear-to-r from-[#0ea5e9] via-[rgba(124,58,237,0.8)] to-[#22c55e]" />\n', "Hero.tsx"), [1]);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-[rgb(124_58_237_/_50%)] to-white" />\n', "Hero.tsx"), [1]);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-[hsl(199_89%_48%)] to-[hsl(142_71%_45%)]" />\n', "Hero.tsx"), []);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-[rgb(0,0,0)] to-[rgb(255,255,255)]" />\n', "Hero.tsx"), []);
  // An rgb() purple outside a gradient stop is not a stop.
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-sky-500 to-cyan-500 shadow-[0_0_8px_rgb(124,58,237)]" />\n', "Hero.tsx"), []);
});

test("slop-gradient reads hsl() hues in turn, rad and grad (issue #173)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  const div = (classes) => `export default function Hero() {\n  return <div className="${classes}">Hi</div>;\n}\n`;
  // All of these are the same purple: a hue of 270deg.
  const flagged = [
    "bg-gradient-to-r from-[hsl(270deg_100%_50%)] to-white",
    "bg-gradient-to-r from-[hsl(0.75turn_100%_50%)] to-white",
    "bg-gradient-to-r from-[hsl(4.7124rad,100%,50%)] to-white",
    "bg-gradient-to-r from-[hsl(300grad_100%_50%)] to-white",
    // Hues wrap: -90deg, -0.25turn and 1.75turn are 270deg too.
    "bg-gradient-to-r from-[hsl(-90deg_100%_50%)] to-white",
    "bg-gradient-to-r from-[hsl(-0.25turn_100%_50%)] to-white",
    "bg-gradient-to-r from-[hsla(1.75turn,100%,50%,0.5)] to-white",
  ];
  for (const classes of flagged) assert.deepStrictEqual(lines(div(classes), "Hero.tsx"), [2], classes);
  // A cyan hue of 180deg, in each unit, stays quiet.
  const quiet = [
    "bg-gradient-to-r from-[hsl(180deg_100%_50%)] to-white",
    "bg-gradient-to-r from-[hsl(0.5turn_100%_50%)] to-white",
    "bg-gradient-to-r from-[hsl(3.1416rad,100%,50%)] to-white",
    "bg-gradient-to-r from-[hsl(200grad_100%_50%)] to-white",
    // A bare number is degrees, not turns: 0.75 is a red.
    "bg-gradient-to-r from-[hsl(0.75_100%_50%)] to-white",
  ];
  for (const classes of quiet) assert.deepStrictEqual(lines(div(classes), "Hero.tsx"), [], classes);
});

test("slop-gradient reads oklch() and oklab() stops", () => {
  const rulesFor = (stops) => scanSource(`.hero { background: linear-gradient(135deg, ${stops}); }\n`, "a.css").map((f) => f.rule).filter((r) => r === "slop-gradient");
  const flagged = [
    "oklch(0.6 0.25 290), oklch(0.7 0.2 330)", // purple to pink
    "oklch(65.6% 0.241 354.308), white", // Tailwind v4 pink-500
    "oklch(0.585 0.233 277.117), white", // Tailwind v4 indigo-500
    "oklch(60% 0.25 290deg / 0.8), white",
    "oklch(0.6 0.25 0.8turn), white",
    "oklab(0.6 0.1 -0.2), white", // purple
    "oklab(65% 50% -12.5%), white", // pink
    "oklch(6e-1 0.25 290), white", // scientific notation
    "oklch(60% 2.5E-1 2.9e2), white",
  ];
  for (const stops of flagged) assert.deepStrictEqual(rulesFor(stops), ["slop-gradient"], stops);
  const quiet = [
    "oklch(0.5 0 0), white", // neutral
    "oklch(0.5 0.03 300), white", // a near-gray with a purple cast
    "oklch(0.5 none 300), white",
    "oklch(0.7 0.15 180), oklch(0.72 0.19 150)", // teal to green
    "oklch(0.623 0.214 259.815), white", // Tailwind v4 blue-500
    "oklab(0.6 -0.1 0.05), white", // green
    "oklch(0 0.5 290), white", // lightness 0 is black
    "oklch(100% 0.5 290), black", // lightness 1 is white
    "oklch(-0.2 0.5 290), white", // clamped to black
    "oklch(0.6 -0.25 110), white", // negative chroma is 0
  ];
  for (const stops of quiet) assert.deepStrictEqual(rulesFor(stops), [], stops);
  // Tailwind arbitrary stops write spaces as underscores.
  const lines = (src) => scanSource(src, "Hero.tsx").filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  assert.deepStrictEqual(lines('<div className="bg-linear-to-r from-[oklch(0.6_0.25_290)] to-white" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="bg-linear-to-r from-[oklch(0.7_0.15_180)] to-white" />\n'), []);
});

test("slop-gradient reads Tailwind v4 bare bg-radial and bg-conic (issue #401)", () => {
  const lines = (src) => scanSource(src, "Hero.tsx").filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  const src = [
    "export const A = () => (",
    "  <>",
    '    <div className="bg-radial from-purple-500 to-pink-500">a</div>',
    '    <div className="bg-conic from-violet-600 to-fuchsia-500">b</div>',
    '    <div className="bg-linear-to-r from-purple-500 to-pink-500">c</div>',
    "  </>",
    ");",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(src), [3, 4, 5]);
  assert.deepStrictEqual(lines('<div className="bg-radial from-zinc-100 to-zinc-300" />\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-conic from-zinc-100 to-zinc-300" />\n'), []);
  // bg-linear alone is not a Tailwind class, and a longer name only starts with bg-radial.
  assert.deepStrictEqual(lines('<div className="bg-linear from-purple-500 to-pink-500" />\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-radialish from-purple-500 to-pink-500" />\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-radial.card from-purple-500 to-pink-500" />\n'), []);
  // Variants, important (either side), negative angles, the v4 interpolation modifier and a v3 prefix keep the utility.
  assert.deepStrictEqual(lines('<div className="hover:bg-radial !bg-conic/oklch from-purple-500 to-pink-500" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="bg-radial! from-purple-500 to-pink-500" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="-bg-conic-180 from-purple-500 to-pink-500" />\n'), [1]);
  assert.deepStrictEqual(lines('<div className="tw-bg-gradient-to-r tw-from-purple-500 tw-to-pink-500" />\n'), [1]);
});

test("slop-gradient reads Tailwind gradients inside @apply (issue #707)", () => {
  const lines = (src, file = "app.css") => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  assert.deepStrictEqual(lines(".hero {\n  @apply bg-gradient-to-r from-purple-600 to-pink-500;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".hero {\n  @apply bg-linear-to-r from-violet-600 to-fuchsia-500;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".hero { @apply bg-radial from-[#7c3aed] to-white; }\n", "app.scss"), [1]);
  assert.deepStrictEqual(lines(".hero { @apply bg-conic from-white via-fuchsia-500 to-white }\n"), [1]);
  const style = ".hero { @apply bg-gradient-to-r from-purple-600 to-pink-500; }";
  assert.deepStrictEqual(lines(`<template><div class="hero" /></template>\n<style>\n${style}\n</style>\n`, "Hero.vue"), [3]);
  assert.deepStrictEqual(lines(`<div class="hero" />\n<style>\n${style}\n</style>\n`, "Hero.svelte"), [3]);
  assert.deepStrictEqual(lines(`---\n---\n<div class="hero" />\n<style>\n${style}\n</style>\n`, "Hero.astro"), [5]);
  // A closing tag may have whitespace before ">".
  assert.deepStrictEqual(lines("<template><div /></template>\n<style>.a { @apply bg-linear-to-r from-purple-600; }</style >\n", "Hero.vue"), [2]);
  assert.deepStrictEqual(lines(`<div class="hero" />\n<style>\n${style}\n</style\n>\n`, "Hero.svelte"), [3]);
  // Near misses: brand-free stops, a flat color, stops with no gradient class, or the class in another @apply.
  assert.deepStrictEqual(lines(".hero { @apply bg-gradient-to-r from-sky-500 to-emerald-500; }\n"), []);
  assert.deepStrictEqual(lines(".hero { @apply bg-purple-600; }\n"), []);
  assert.deepStrictEqual(lines(".hero { @apply from-purple-600 to-pink-500; }\n"), []);
  assert.deepStrictEqual(lines(".a { @apply bg-gradient-to-r; }\n.b { @apply from-purple-600 to-pink-500; }\n"), []);
  assert.deepStrictEqual(lines(".hero { @apply bg-radialish from-purple-600 to-pink-500; }\n"), []);
  // In a web file only <style> blocks are CSS: @apply in markup is not read.
  assert.deepStrictEqual(lines('<template><div title="@apply bg-linear-to-r" class="from-purple-600 to-pink-500" /></template>\n', "Hero.vue"), []);
  // A logo, icon or brand stylesheet keeps its gradient.
  assert.deepStrictEqual(lines(`${style}\n`, "AppLogo.css"), []);
});

test("slop-gradient reads Chakra UI's bgGradient and gradientFrom/To props", () => {
  const lines = (src) => scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  for(const src of [
    '<Box bgGradient="linear(to-r, purple.500, pink.500)" />\n',
    '<Box bgGradient="radial(violet.400, purple.700)" />\n',
    '<Box bgGradient="linear(to-r, #7928CA, #FF0080)" />\n',
    '<Box bgGradient="to-r" gradientFrom="purple.500" gradientTo="pink.500" />\n',
    '<Box bgGradient={"linear(to-r, purple.500, pink.500)"} />\n',
    '<Box bgGradient={"to-r"} gradientFrom={"purple.500"} gradientTo={`pink.500`} />\n',
    '<Box gradientFrom="purple.500" gradientTo="pink.500" onClick={() => a < b} bgGradient="to-r" />\n',
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }

  assert.deepStrictEqual(lines('<Box bgGradient="linear(to-r, blue.500, cyan.400)" />\n'), []);
  assert.deepStrictEqual(lines('<Box bgGradient="to-r" gradientFrom="teal.400" gradientTo="green.500" />\n'), []);
  assert.deepStrictEqual(lines('<Box bg="purple.500" />\n'), []);
});

test("slop-gradient reads conic gradients (issue #373)", () => {
  const rulesFor = (src, file = "a.css") => scanSource(src, file).map((f) => f.rule).filter((r) => r === "slop-gradient");
  const flagged = [
    ".b { background: conic-gradient(from 0deg, #8b5cf6, #ec4899, #8b5cf6); }\n",
    ".b { background: repeating-conic-gradient(#7c3aed 0 10deg, #db2777 10deg 20deg); }\n",
    ".c { background: repeating-linear-gradient(45deg, #7c3aed 0 10px, #db2777 10px 20px); }\n",
  ];
  for (const src of flagged) assert.deepStrictEqual(rulesFor(src), ["slop-gradient"], src);
  assert.deepStrictEqual(rulesFor(".b { background: conic-gradient(from 0deg, #e4e4e7, #a1a1aa, #e4e4e7); }\n"), []);
  assert.deepStrictEqual(rulesFor('<div className="bg-[conic-gradient(#8b5cf6,#ec4899)]" />\n', "Hero.tsx"), ["slop-gradient"]);
  assert.deepStrictEqual(rulesFor('const g = ctx.createConicGradient(0, 100, 100);\ng.addColorStop(0, "#7c3aed");\ng.addColorStop(1, "#ec4899");\n', "a.js"), ["slop-gradient"]);
  assert.deepStrictEqual(rulesFor('const g = ctx.createConicGradient(0, 100, 100);\ng.addColorStop(0, "#ffffff");\ng.addColorStop(1, "#f4f4f5");\n', "a.js"), []);
});

test("slop-gradient flags SwiftUI MeshGradient (issue #375)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  assert.deepStrictEqual(lines("Rectangle().fill(MeshGradient(width: 2, height: 2, points: [...], colors: [.indigo, .purple, .pink, .blue]))\n", "a.swift"), [1]);
  assert.deepStrictEqual(lines("Rectangle().fill(LinearGradient(colors: [.purple, .pink], startPoint: .top, endPoint: .bottom))\n", "a.swift"), [1]);
  assert.deepStrictEqual(lines("Rectangle().fill(MeshGradient(width: 2, height: 2, points: [...], colors: [.black, .white, .gray]))\n", "a.swift"), []);
  assert.deepStrictEqual(lines("Rectangle().fill(MeshGradient(width: 2, height: 2, points: [...], colors: [.blue, .cyan, .teal]))\n", "a.swift"), []);
});

test("slop-gradient reads CSS named colors in the slop band (issue #163)", () => {
  const rulesFor = (src) => scanSource(src, "a.css").map((f) => f.rule).filter((r) => r === "slop-gradient");
  for (const name of ["rebeccapurple", "mediumpurple", "blueviolet", "darkviolet", "darkorchid", "mediumorchid", "hotpink", "deeppink", "mediumvioletred", "RebeccaPurple"]) {
    assert.deepStrictEqual(rulesFor(`.a { background: linear-gradient(${name}, white); }\n`), ["slop-gradient"], name);
  }
  assert.deepStrictEqual(rulesFor(".a { background: linear-gradient(skyblue, seagreen); }\n"), []);
});

test("slop-gradient reads only the gradient's own colors (issue #67)", () => {
  const gradientLines = (src, file) =>
    scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  // A purple that is not one of the stops: the next rule, a child's style, the
  // next statement, another prop. None of these gradients is purple.
  const notStops = [
    [".hero { background: linear-gradient(#ffffff, #f4f4f5); }\n.btn { color: #7c3aed; }\n", "a.css"],
    ['<LinearGradient colors={["#ffffff", "#f4f4f5"]}>\n  <Text style={{ color: "#7c3aed" }}>Hi</Text>\n</LinearGradient>\n', "a.tsx"],
    ['<div style={{ background: "linear-gradient(#fff, #f4f4f5)", color: "#7c3aed" }} />\n', "a.tsx"],
    ["Rectangle().fill(LinearGradient(colors: [.white, .gray], startPoint: .top, endPoint: .bottom))\n  .foregroundStyle(.purple)\n", "a.swift"],
    ["val bg = Brush.verticalGradient(listOf(Color.White, Color.LightGray))\nval accent = Color(0xFF7C3AED)\n", "a.kt"],
    ['const g = ctx.createLinearGradient(0, 0, 200, 0);\ng.addColorStop(0, "#ffffff");\ng.addColorStop(1, "#f4f4f5");\nctx.strokeStyle = "#7c3aed";\n', "a.js"],
  ];
  notStops.push(["import UIKit\nlet layer = CAGradientLayer()\nfunc setup() { layer.colors = [UIColor.systemGray.cgColor, UIColor.white.cgColor] }\n", "Layer.swift"]); // issue #468
  notStops.push(["import UIKit\nlet gradient: CAGradientLayer = CAGradientLayer()\nfunc setup() { gradient.colors = [UIColor.systemGray.cgColor, UIColor.white.cgColor] }\n", "TypedQuiet.swift"]);
  notStops.push(["import UIKit\nfinal class V { let gradient = CAGradientLayer()\n  func setup() { other.gradient.colors = [UIColor.systemPurple.cgColor, UIColor.systemPink.cgColor] } }\n", "OtherRecv.swift"]);
  for (const [src, file] of notStops) assert.deepStrictEqual(gradientLines(src, file), [], src);
  // Purple stops wherever a gradient keeps them stay flagged: in the call, the
  // element's props, SVG <stop> children, or the canvas and Android calls that
  // follow a constructor taking no colors.
  const stops = [
    ['<svg><linearGradient id="g"><stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#ec4899"/></linearGradient></svg>\n', "a.html"],
    ['<LinearGradient id="g" x1="0" y1="0" x2="1" y2="0">\n  <Stop offset="0" stopColor="#7c3aed" />\n</LinearGradient>\n', "a.tsx"],
    ['const g = ctx.createLinearGradient(0, 0, 200, 0);\ng.addColorStop(0, "#7c3aed");\ng.addColorStop(1, "#ec4899");\n', "a.js"],
    ["val d = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0xFF7C3AED.toInt(), 0xFFEC4899.toInt()))\n", "a.kt"],
    ["val d = GradientDrawable().apply {\n  colors = intArrayOf(0xFF7C3AED.toInt(), 0xFFEC4899.toInt())\n}\n", "a.kt"],
    ["decoration: BoxDecoration(gradient: LinearGradient(colors: [Colors.deepPurple, Colors.pink])),\n", "a.dart"],
    ['<div className="bg-[linear-gradient(90deg,#7c3aed,#ec4899)]" />\n', "a.tsx"],
  ];
  for (const [src, file] of stops) assert.deepStrictEqual(gradientLines(src, file), [1], src);
  // Stops that need the whole expression or the variable's whole lifetime.
  const spread = [
    // A ">" inside a JSX expression does not end the <Stop> tag.
    ['<LinearGradient id="g">\n  <Stop offset={i > 0 ? "0" : "1"} stopColor="#7c3aed" />\n</LinearGradient>\n', "a.tsx", [1]],
    // The assignment and the constructor on different lines.
    ['const g =\n  ctx.createLinearGradient(0, 0, 1, 0);\ng.addColorStop(0, "#7c3aed");\n', "a.js", [2]],
    // Another gradient built before this one's stops are added.
    ['const a = ctx.createLinearGradient(0, 0, 1, 0);\nconst b = ctx.createLinearGradient(0, 0, 1, 0);\na.addColorStop(0, "#7c3aed");\nb.addColorStop(0, "#ffffff");\n', "a.js", [1]],
    // UIKit CAGradientLayer keeps its colors on the variable (issue #468).
    ["import UIKit\nlet layer = CAGradientLayer()\nfunc setup() { layer.colors = [UIColor.systemPurple.cgColor, UIColor.systemPink.cgColor] }\n", "Layer.swift", [2]],
    // A typed declaration and a self. receiver (review of #522).
    ["import UIKit\nlet gradient: CAGradientLayer = CAGradientLayer()\nfunc setup() { gradient.colors = [UIColor.systemPurple.cgColor, UIColor.systemPink.cgColor] }\n", "Typed.swift", [2]],
    ["import UIKit\nfinal class V { let gradient = CAGradientLayer()\n  func setup() { self.gradient.colors = [UIColor.systemPurple.cgColor, UIColor.systemPink.cgColor] } }\n", "SelfRecv.swift", [2]],
    // A colors assignment that spans lines.
    ["val d = GradientDrawable()\nd.colors = intArrayOf(\n  0xFF7C3AED.toInt()\n)\n", "a.kt", [1]],
    // A reassigned variable: each gradient keeps only its own stops.
    ['let g = ctx.createLinearGradient(0, 0, 1, 0);\ng.addColorStop(0, "#ffffff");\ng = ctx.createLinearGradient(0, 0, 1, 0);\ng.addColorStop(0, "#7c3aed");\n', "a.js", [3]],
    // A declaration of the same name in a nested block shadows the variable;
    // it does not end it.
    ['const g = ctx.createLinearGradient(0, 0, 1, 0);\nfunction helper() {\n  const g = null;\n}\ng.addColorStop(0, "#7c3aed");\n', "a.js", [1]],
    // The variable ends with its block: a sibling function's own g is another gradient.
    ['function a() {\n  const g = ctx.createLinearGradient(0, 0, 1, 0);\n  g.addColorStop(0, "#ffffff");\n}\nfunction b() {\n  const g = ctx.createLinearGradient(0, 0, 1, 0);\n  g.addColorStop(0, "#7c3aed");\n}\n', "a.js", [6]],
    // A "$" identifier, and a member of another object that shares the name.
    ['const $g = ctx.createLinearGradient(0, 0, 1, 0);\n$g.addColorStop(0, "#7c3aed");\n', "a.js", [1]],
    ['const g = ctx.createLinearGradient(0, 0, 1, 0);\ng.addColorStop(0, "#ffffff");\nother.g.addColorStop(0, "#7c3aed");\n', "a.js", []],
  ];
  for (const [src, file, lines] of spread) assert.deepStrictEqual(gradientLines(src, file), lines, src);
});

test("gradient-text flags a color's .gradient in foregroundStyle (issue #788)", () => {
  const rules = (src) => scanSource(src, "Paywall.swift", { kind: "mobile" }).map((f) => f.rule);
  for (const style of [
    ".blue.gradient",
    "Color.accentColor.gradient",
    "Color(\"Brand\").gradient",
    "Color(hex: \"#7C3AED\").gradient",
    "Color(.systemBlue).gradient",
    ".white, .blue.gradient",
  ]) {
    assert.deepStrictEqual(rules(`Text("Pro")\n  .foregroundStyle(${style})\n`), ["gradient-text"], style);
  }
  assert.deepStrictEqual(rules('Text("Pro")\n  .foregroundStyle(.secondary)\n  .background(Color(hex: "#111").gradient)\n'), []);
  assert.deepStrictEqual(rules('Text("Pro")\n  .foregroundStyle(.purple.gradient)\n').sort(), ["gradient-text", "slop-gradient"]);
  assert.deepStrictEqual(rules("Circle()\n  .fill(.blue.gradient)\n  .background(.blue.gradient)\n"), []);
});

test("gradient-text ends bg-clip-text at a token boundary", () => {
  const lines = (src) => scanSource(src, "A.tsx", { kind: "web" }).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  // bg-clip-text-x is a different class, not the clip-to-text utility.
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text-x text-transparent">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text text-transparent">a</div>\n'), [1]);
});

test("token boundaries for decorative-pulse and gradient-text", () => {
  const lines = (rule, src) => scanSource(src, "A.tsx", { kind: "web" }).filter((f) => f.rule === rule).map((f) => f.line);
  assert.deepStrictEqual(lines("decorative-pulse", '<div className="animate-[pulse_2s_ease-in-out_infinite]x">a</div>\n'), []);
  assert.deepStrictEqual(lines("decorative-pulse", '<div className="animate-[pulse_2s_ease-in-out_infinite]">a</div>\n'), [1]);
  assert.deepStrictEqual(lines("gradient-text", '<div className="bg-gradient-to-r from-violet-500 to-indigo-500 xbg-clip-text text-transparent">a</div>\n'), []);
  assert.deepStrictEqual(lines("gradient-text", '<div className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text-x text-transparent">a</div>\n'), []);
  assert.deepStrictEqual(lines("gradient-text", '<div className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text text-transparent">a</div>\n'), [1]);
});

test("gradient-text does not read a percent sign after bg-clip-text", () => {
  const lines = (src) => scanSource(src, "A.tsx", { kind: "web" }).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  // bg-clip-text% is not the clip utility; the token ends after the word.
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text% text-transparent">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text text-transparent">a</div>\n'), [1]);
});

test("gradient-text flags text brushes only, not gradient backgrounds (issue #66)", () => {
  // Issue #66: a neutral gradient background has no text in it.
  const background = "Box(Modifier.background(brush = Brush.verticalGradient(listOf(Color.White, Color.LightGray))))\n";
  assert.deepStrictEqual(scanSource(background, "a.kt"), []);
  const border = "Box(Modifier.border(2.dp, brush = Brush.linearGradient(listOf(Color.White, Color.LightGray))))\n";
  assert.deepStrictEqual(scanSource(border, "a.kt"), []);
  // A brush passed to text still flags.
  const textStyle = "Text(\"Hello\", style = TextStyle(brush = Brush.linearGradient(listOf(Color.Red, Color.Blue))))\n";
  assert.deepStrictEqual(scanSource(textStyle, "a.kt").map((f) => f.rule), ["gradient-text"]);
  const spanStyle = "buildAnnotatedString { withStyle(SpanStyle(brush = Brush.linearGradient(listOf(Color.Red, Color.Blue)))) { append(\"Hi\") } }\n";
  assert.deepStrictEqual(scanSource(spanStyle, "a.kt").map((f) => f.rule), ["gradient-text"]);
  const copied = "Text(\"Hi\", style = MaterialTheme.typography.headlineLarge.copy(brush = Brush.linearGradient(listOf(Color.Red, Color.Blue))))\n";
  assert.deepStrictEqual(scanSource(copied, "a.kt").map((f) => f.rule), ["gradient-text"]);
  assert.deepStrictEqual(scanSource('<Text data-variant="gradient" data-gradient={{ from: "indigo", to: "cyan" }}>Pro</Text>\n', "a.tsx"), []);
});

test("gradient-text reads Chakra UI bgGradient with bgClip text (issue #1206)", () => {
  const rules = (s) => scanSource(s, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "gradient-text").map((f) => f.rule + ":" + f.line);
  assert.deepStrictEqual(rules('<Text bgGradient="linear(to-l, #7928CA, #FF0080)" bgClip="text" fontSize="6xl">Welcome</Text>\n'), ["gradient-text:1"]);
  assert.deepStrictEqual(rules('<Heading bgGradient="linear(to-r, teal.500, green.500)" backgroundClip="text">Welcome</Heading>\n'), ["gradient-text:1"]);
  assert.deepStrictEqual(rules('<Text bgGradient="to-r" gradientFrom="cyan.400" gradientTo="purple.500" bgClip="text">Welcome</Text>\n'), ["gradient-text:1"]);
  assert.deepStrictEqual(rules('<Heading bgGradient="linear(to-r, teal.500, green.500)" onClick={() => a < b} bgClip="text">Welcome</Heading>\n'), ["gradient-text:1"]);
  assert.deepStrictEqual(rules('<Text\n  bgGradient="linear(to-r, teal.500, green.500)"\n  bgClip={"text"}\n>\n  Welcome\n</Text>\n'), ["gradient-text:3"]);
  // A gradient surface with no text clip stays quiet.
  assert.deepStrictEqual(rules('<Box bgGradient="linear(to-r, teal.500, green.500)" p={8}>Welcome</Box>\n'), []);
  // A text clip on a tag with no gradient is not this rule's business.
  assert.deepStrictEqual(rules('<Box bgClip="text">Welcome</Box>\n<Box bgGradient="linear(to-r, red, blue)" />\n'), []);
});

test("gradient-text reads many Compose brushes in one file the same as one at a time (issue #612)", () => {
  const src = [
    "Text(\"a\", style = TextStyle(brush = Brush.linearGradient(c)))",
    "Box(Modifier.background(brush = Brush.verticalGradient(c)))",
    "Text(\"b\", style = TextStyle (color = pick(x), brush = Brush.linearGradient(c)))",
    "Box(Modifier.border(1.dp, brush = Brush.linearGradient(c)))",
    "Text(\"c\", style = headline.copy(fontSize = sp(2), brush = Brush.linearGradient(c)))",
    "MyTextStyle(brush = Brush.linearGradient(c))",
    "withStyle(SpanStyle(\n  brush = Brush.linearGradient(c))) { append(\"d\") }",
    "brush = Brush.linearGradient(c)",
  ].join("\n") + "\n";
  const lines = scanSource(src, "a.kt").filter((f) => f.rule === "gradient-text").map((f) => f.line);
  // The SpanStyle brush is on line 8; the bare brush on line 9 is in no call.
  assert.deepStrictEqual(lines, [1, 3, 5, 8]);
});

test("gradient-text flags a text brush kept in a val (issue #577)", () => {
  const declared = "val gradient = Brush.linearGradient(listOf(Color(0xFF2563EB), Color(0xFF0891B2)))\n";
  const byName = "Text(\"Hello\", style = TextStyle(brush = gradient))\n";
  assert.deepStrictEqual(scanSource(declared + byName, "Hero.kt", { kind: "mobile" }).map((f) => f.rule), ["gradient-text"]);
  const remembered = "val gradient = remember { Brush.linearGradient(listOf(Color(0xFF2563EB), Color(0xFF0891B2))) }\n";
  assert.deepStrictEqual(scanSource(remembered + byName, "Hero.kt", { kind: "mobile" }).map((f) => f.rule), ["gradient-text"]);
  const copied = "Text(\"Hi\", style = headline.copy(brush = gradient))\n";
  assert.deepStrictEqual(scanSource(declared + copied, "Hero.kt", { kind: "mobile" }).map((f) => f.rule), ["gradient-text"]);
  // Quiet: a gradient background with the same val, a solid brush, and no matching val.
  const background = "Box(Modifier.background(brush = gradient))\n";
  assert.deepStrictEqual(scanSource(declared + background, "Hero.kt", { kind: "mobile" }), []);
  const solid = "val solid = SolidColor(Color.Blue)\nText(\"Hello\", style = TextStyle(brush = solid))\n";
  assert.deepStrictEqual(scanSource(solid, "Hero.kt", { kind: "mobile" }), []);
  assert.deepStrictEqual(scanSource(byName, "Hero.kt", { kind: "mobile" }), []);
});

test("gradient-text resolves typed brush declarations in their lexical scope", () => {
  const source = `fun gradientTitle() {
  val gradient: Brush = Brush.linearGradient(listOf(Color.Red, Color.Blue))
  Text("Gradient", style = TextStyle(brush = gradient))
}
fun solidTitle() {
  val gradient: Brush = SolidColor(Color.Blue)
  Text("Solid", style = TextStyle(brush = gradient))
}
`;
  assert.deepStrictEqual(scanSource(source, "Hero.kt", { kind: "mobile" }).map((f) => f.rule), ["gradient-text"]);
});

test("gradient-text respects a shadowed brush within and after its block", () => {
  const source = `fun title() {
  val gradient = remember { Brush.linearGradient(listOf(Color.Red, Color.Blue)) }
  run {
    val gradient: Brush = SolidColor(Color.Blue)
    Text("Solid", style = TextStyle(brush = gradient))
  }
  Text("Gradient", style = TextStyle(brush = gradient))
}
`;
  assert.deepStrictEqual(scanSource(source, "Hero.kt", { kind: "mobile" }).map((f) => f.line), [7]);
});

test("gradient-text skips background-clip: text in an @supports condition (issue #1136)", () => {
  const lines = (src, file = "hero.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  // The issue's repro: only the real declaration inside the block reports.
  assert.deepStrictEqual(lines("@supports (background-clip: text) {\n  .title { background-image: linear-gradient(90deg, #0ea5e9, #10b981); background-clip: text; color: transparent; }\n}\n"), [2]);
  assert.deepStrictEqual(lines("@supports (-webkit-background-clip: text) or (background-clip: text) {\n  .title { -webkit-background-clip: text; }\n}\n"), [2]);
  assert.deepStrictEqual(lines("@supports (display: grid) and\n  (background-clip: text) {\n  .title { background-clip: text; }\n}\n"), [3]);
  // A solid color fallback under @supports not has no gradient text at all.
  assert.deepStrictEqual(lines("@supports not ((-webkit-background-clip: text) or (background-clip: text)) {\n  .title { color: #0ea5e9; }\n}\n"), []);
  // Outside a condition it still reports, including in a block after one, and in a Vue style block.
  assert.deepStrictEqual(lines(".title { background-image: linear-gradient(90deg, #0ea5e9, #10b981); background-clip: text; color: transparent; }\n"), [1]);
  assert.deepStrictEqual(lines("@supports (display: grid) {\n  .grid { display: grid; }\n}\n.title { background-clip: text; }\n"), [4]);
  assert.deepStrictEqual(lines('<template><h1 class="title">Hi</h1></template>\n<style>\n@supports (background-clip: text) {\n  .title { background-clip: text; }\n}\n</style>\n', "Hero.vue"), [4]);
  // Any case, any length of condition, and a ";" inside a quoted selector value.
  assert.deepStrictEqual(lines("@SUPPORTS (background-clip: text) {\n  .title { background-clip: text; }\n}\n"), [2]);
  assert.deepStrictEqual(lines(`@supports ${"(display: grid) and ".repeat(30)}(background-clip: text) {\n  .title { background-clip: text; }\n}\n`), [2]);
  assert.deepStrictEqual(lines('@supports selector([data-x=";"]) and (background-clip: text) {\n  .title { background-clip: text; }\n}\n'), [2]);
  // Prose that mentions @supports is not a condition.
  assert.deepStrictEqual(lines('<p>Use @supports for feature detection</p>\n<h1 style="background-clip: text">Hi</h1>\n', "index.html"), [2]);
});

test("gradient-text detects JavaScript background clip properties (issue #576)", () => {
  const flagged = [
    '<Typography sx={{ WebkitBackgroundClip: "text" }}>Ship faster</Typography>\n',
    "<h1 style={{ backgroundClip: \"text\" }}>Ship faster</h1>\n",
    "<h1 style={{ backgroundClip: 'text' }}>Ship faster</h1>\n",
    "<h1 style={{ backgroundClip: `text` }}>Ship faster</h1>\n",
    '<Typography sx={{ "WebkitBackgroundClip": "text" }}>Ship faster</Typography>\n',
    '<Typography sx={{ "-webkit-background-clip": "text" }}>Ship faster</Typography>\n',
    '<Typography sx={{ "backgroundClip": "text" }}>Ship faster</Typography>\n',
    '<h1 style={{ note: \'backgroundClip: "text",\', backgroundClip: "text" }} />\n',
    '<h1 css={{ WebkitBackgroundClip: "text" }}>Ship faster</h1>\n',
    'const Title = styled.h1({ "-webkit-background-clip": "text" });\n',
    'const heroTitle = { backgroundClip: "text", color: "transparent" };\n',
    '<Box sx={{ "& .title": { backgroundClip: "text" } }} />\n',
  ];

  for (const source of flagged) {
    assert.deepStrictEqual(
      scanSource(source, "Hero.tsx").filter((f) => f.rule === "gradient-text").map((f) => f.rule),
      ["gradient-text"],
      source,
    );
  }

  const quiet = [
    '<h1 style={{ backgroundClip: "padding-box" }}>Title</h1>\n',
    '<h1 style={{ backgroundClip: "border-box" }}>Title</h1>\n',
    '<h1 style={{ textBackgroundClip: "text" }}>Title</h1>\n',
    '<h1 style={{ backgroundClip: "text something" }} />\n',
    'const textBackgroundClip = "text";\n',
  ];

  for (const source of quiet) {
    assert.deepStrictEqual(
      scanSource(source, "Hero.tsx").filter((f) => f.rule === "gradient-text"),
      [],
      source,
    );
  }

  // A JSX-looking sequence in a JavaScript string must not hide real JSX.
  const afterString = 'const hint = "<X {";\nconst Hero = () => <h1 style={{ backgroundClip: \'text\' }} />;\n';
  assert.deepStrictEqual(
    scanSource(afterString, "Hero.tsx").filter((f) => f.rule === "gradient-text").map((f) => f.line),
    [2],
  );

  // Report the property's line, not the opening JSX tag's line.
  const multiline = '<h1 style={{\n  color: "red",\n  backgroundClip: "text",\n}} />\n';
  assert.deepStrictEqual(
    scanSource(multiline, "Hero.tsx").filter((f) => f.rule === "gradient-text").map((f) => f.line),
    [3],
  );
});

test("gradient-text bounds scanning of unterminated JSX tag candidates", () => {
  const source = "<X ".repeat(30_000);
  assert.deepStrictEqual(
    scanSource(source, "Hero.tsx").filter((f) => f.rule === "gradient-text"),
    [],
  );
});

test("gradient-text reads a Flutter ShaderMask only when its child is text (issue #1080)", () => {
  const lines = (src) => scanSource(src, "cover.dart", { kind: "mobile" }).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  const mask = (child, colors = "Colors.purple, Colors.pink") =>
    `ShaderMask(\n  shaderCallback: (rect) => const LinearGradient(colors: [${colors}]).createShader(rect),\n  child: ${child},\n)\n`;
  // A fade over an image or a list has no text in it.
  assert.deepStrictEqual(lines("ShaderMask(\n  shaderCallback: (rect) => const LinearGradient(\n    begin: Alignment.topCenter,\n    end: Alignment.bottomCenter,\n    colors: [Colors.black, Colors.transparent],\n  ).createShader(rect),\n  blendMode: BlendMode.dstIn,\n  child: Image.asset(\"assets/cover.jpg\"),\n)\n"), []);
  assert.deepStrictEqual(lines("ShaderMask(\n  shaderCallback: (rect) => const LinearGradient(colors: [Colors.white, Colors.transparent]).createShader(rect),\n  blendMode: BlendMode.dstIn,\n  child: ListView(children: rows),\n)\n"), []);
  assert.deepStrictEqual(lines(mask("Padding(padding: EdgeInsets.all(8), child: Image.asset('a.png'))")), []);
  // Text, in the forms the issue lists, still reports, also through one layout widget.
  for (const child of ["const Text(\"Dashboard\")", "Text('Dashboard', style: style)", "Text.rich(span)", "RichText(text: span)", "SelectableText('Dashboard')", "Padding(padding: EdgeInsets.all(8), child: Text('Hi'))", "const Center(child: Text('Hi'))"]) {
    assert.deepStrictEqual(lines(mask(child)), [1], child);
  }
  assert.deepStrictEqual(lines("ShaderMask(shaderCallback: (r) => g.createShader(r), child: Text('Hi'))\n"), [1]);
});

test("gradient-text flags Flutter text painted with a gradient shader (issue #147)", () => {
  const lines = (src) => scanSource(src, "title.dart").filter((f) => f.rule === "gradient-text").map((f) => f.line);
  const title = "Text('Welcome', style: TextStyle(foreground: Paint()..shader = const LinearGradient(colors: [Color(0xFF0EA5E9), Color(0xFF22C55E)]).createShader(bounds)))\n";
  assert.deepStrictEqual(lines(title), [1]);
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..shader = RadialGradient(colors: c).createShader(r))\n"), [1]);
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..shader=SweepGradient(colors: c).createShader(r))\n"), [1]);
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..shader = ui.Gradient.linear(a, b, colors))\n"), [1]);
  // An import prefix other than ui, and spaces inside Paint( ).
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..shader = dart_ui.Gradient.linear(a, b, colors))\n"), [1]);
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..shader = material.LinearGradient(colors: c).createShader(r))\n"), [1]);
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint( )..shader = LinearGradient(colors: c).createShader(r))\n"), [1]);
  // Other cascades may come first, also on their own lines as dart format writes them.
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..style = PaintingStyle.fill..shader = LinearGradient(colors: c).createShader(r))\n"), [1]);
  assert.deepStrictEqual(lines("TextStyle(\n  foreground: Paint()\n    ..color = Colors.red.withOpacity(0.5)\n    ..shader = const LinearGradient(colors: c).createShader(r),\n)\n"), [2]);
  // dart format moves a long value to the line after the =.
  assert.deepStrictEqual(lines("TextStyle(\n  foreground: Paint()\n    ..color =\n        Colors.black\n    ..shader = LinearGradient(colors: c).createShader(r),\n)\n"), [2]);
  assert.deepStrictEqual(lines("TextStyle(\n  foreground: Paint()\n    ..color =\n        Colors.black,\n  background: Paint()..shader = LinearGradient(colors: c).createShader(r),\n)\n"), []);
  // A solid paint is not gradient text, even with a gradient later on the line.
  assert.deepStrictEqual(lines("Text('Hi', style: TextStyle(foreground: Paint()..color = Colors.black))\n"), []);
  assert.deepStrictEqual(lines("Text('a', style: TextStyle(foreground: Paint()..color = c)); final p = Paint()..shader = LinearGradient(colors: c).createShader(r);\n"), []);
  assert.deepStrictEqual(lines("TextStyle(foreground: (Paint()..shader = LinearGradient(colors: c).createShader(r)))\n"), [1]);
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..shader = (LinearGradient(colors: c)).createShader(r))\n"), [1]);
  // The next argument is not part of the foreground paint.
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..color = c, background: Paint()..shader = LinearGradient(colors: c).createShader(r))\n"), []);
  // Nested and multi-line calls in an earlier cascade.
  assert.deepStrictEqual(lines("TextStyle(foreground: Paint()..color = Colors.red.withAlpha(alpha.round())..shader = LinearGradient(colors: c).createShader(r))\n"), [1]);
  assert.deepStrictEqual(lines("TextStyle(\n  foreground: Paint()\n    ..color = Color.fromARGB(\n      255, 0, 0, 0)\n    ..shader = LinearGradient(colors: c).createShader(r),\n)\n"), [2]);
  assert.deepStrictEqual(lines("final p = Paint()..shader = ui.Gradient.linear(a, b, colors);\n"), []);
  // A long cascade on one line stays fast: a value cannot run on into the next .. operator.
  const chain = Array.from({ length: 24 }, (_, i) => `..p${i} = Colors.red.withAlpha(${i})`).join("");
  const started = Date.now();
  assert.deepStrictEqual(lines(`TextStyle(foreground: Paint()${chain}..blendMode = BlendMode.src)\n`), []);
  assert.ok(Date.now() - started < 500, `took ${Date.now() - started} ms`);
  assert.deepStrictEqual(lines(`TextStyle(foreground: Paint()${chain}..shader = LinearGradient(colors: c).createShader(r))\n`), [1]);
  const spaced = Array.from({ length: 24 }, (_, i) => ` ..p${i} = x${i}`).join("");
  const spacedStart = Date.now();
  assert.deepStrictEqual(lines(`TextStyle(foreground: Paint()${spaced} ..blendMode = b)\n`), []);
  assert.ok(Date.now() - spacedStart < 500, `took ${Date.now() - spacedStart} ms`);
  assert.deepStrictEqual(lines(`TextStyle(foreground: Paint()${spaced} ..shader = LinearGradient(colors: c).createShader(r))\n`), [1]);
  // A long run of spaces inside a value is read once, not once per space.
  const wide = `TextStyle(foreground: Paint()..p0 = a${" ".repeat(20000)}b..blendMode = c)\n`;
  const wideStart = Date.now();
  assert.deepStrictEqual(lines(wide), []);
  assert.ok(Date.now() - wideStart < 200, `took ${Date.now() - wideStart} ms`);
});

test("gradient-text flags an Android TextView painted with a gradient shader (issue #623)", () => {
  const lines = (src) => scanSource(src, "Title.kt", { kind: "mobile" }).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  assert.deepStrictEqual(lines("binding.title.paint.shader = LinearGradient(0f, 0f, width, 0f, start, end, Shader.TileMode.CLAMP)\n"), [1]);
  assert.deepStrictEqual(lines("titleView.paint.shader = LinearGradient(0f, 0f, width, 0f, start, end, Shader.TileMode.CLAMP)\n"), [1]);
  assert.deepStrictEqual(lines("titleView.paint.shader = RadialGradient(cx, cy, radius, start, end, Shader.TileMode.CLAMP)\n"), [1]);
  assert.deepStrictEqual(lines("titleView.paint.shader = SweepGradient(cx, cy, start, end)\n"), [1]);
  // A qualified class name and a safe-call chain to the view.
  assert.deepStrictEqual(lines("titleView.paint.shader = android.graphics.LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n"), [1]);
  assert.deepStrictEqual(lines("val w = 1f\nbinding?.title?.paint.shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n"), [2]);
  // A chain split over lines, or with spaces around a dot, is reported at its first line.
  assert.deepStrictEqual(lines("binding.title\n    .paint\n    .shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n"), [1]);
  assert.deepStrictEqual(lines("titleView.paint .shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n"), [1]);
  // Quiet: a custom View's own paint draws a surface (a ring, a chart), not text.
  assert.deepStrictEqual(lines("override fun onDraw(canvas: Canvas) {\n  paint.shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n}\n"), []);
  assert.deepStrictEqual(lines("this.paint.shader = SweepGradient(cx, cy, start, end)\n"), []);
  assert.deepStrictEqual(lines("this\n    .paint.shader = SweepGradient(cx, cy, start, end)\n"), []);
  assert.deepStrictEqual(lines("val w = width\npaint.shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n"), []);
  assert.deepStrictEqual(lines("this@RingView.paint.shader = SweepGradient(cx, cy, start, end)\n"), []);
  assert.deepStrictEqual(lines("ringPaint.shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n"), []);
  // Quiet: clearing the shader, and the same text in a comment.
  assert.deepStrictEqual(lines("textView.paint.shader = null\n"), []);
  assert.deepStrictEqual(lines("// titleView.paint.shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)\n"), []);
});

test("gradient-text reads Mantine's variant=\"gradient\" (issue #1207)", () => {
  const lines = (src) => scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  assert.deepStrictEqual(lines('<Text variant="gradient" gradient={{ from: "blue", to: "cyan" }}>Hi</Text>\n'), [1]);
  // The hero example writes component="span" in front of the variant.
  assert.deepStrictEqual(lines('<Text component="span" variant="gradient" gradient={{ from: "blue", to: "cyan" }} inherit>Hi</Text>\n'), [1]);
  // A brace-wrapped static string is the same variant.
  assert.deepStrictEqual(lines('<Text variant={"gradient"} gradient={{ from: "blue", to: "cyan" }}>Hi</Text>\n'), [1]);
  // Both props are needed: the variant alone is the theme color, gradient alone is ignored.
  assert.deepStrictEqual(lines('<Text variant="gradient">Hi</Text>\n'), []);
  assert.deepStrictEqual(lines('<Text gradient={{ from: "blue", to: "cyan" }}>Hi</Text>\n'), []);
  assert.deepStrictEqual(lines('<Text variant="text" gradient={{ from: "blue" }}>Hi</Text>\n'), []);
  // Mantine's <Title> takes the same variant and gradient props.
  assert.deepStrictEqual(lines('<Title order={1} variant="gradient" gradient={{ from: "blue", to: "cyan" }}>Hi</Title>\n'), [1]);
  assert.deepStrictEqual(lines('<Title variant="gradient">Hi</Title>\n'), []);
  assert.deepStrictEqual(lines('<Title gradient={{ from: "blue", to: "cyan" }}>Hi</Title>\n'), []);
});

test("gradient-text reports the prefixed and the plain text clip of one rule once", () => {
  const lines = (src, file = "a.css") => scanSource(src, file).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  const grad = "background: linear-gradient(90deg, #7c3aed, #ec4899);";
  assert.deepStrictEqual(lines(`.title {\n  ${grad}\n  -webkit-background-clip: text;\n  background-clip: text;\n}\n`), [3]);
  assert.deepStrictEqual(lines(`.title {\n  ${grad}\n  background-clip: text;\n  -webkit-background-clip: text;\n}\n`), [3]);
  assert.deepStrictEqual(lines('const Title = () => <h1 style={{ backgroundClip: "text",\n  WebkitBackgroundClip: "text" }}>Hi</h1>;\n', "Title.tsx"), [1]);
  // two rules are two gradient texts
  assert.deepStrictEqual(lines(`.a { ${grad} background-clip: text; }\n.b { ${grad} -webkit-background-clip: text; }\n`), [1, 2]);
  const span = `<span style="${grad} background-clip: text">A</span>`;
  assert.deepStrictEqual(lines(`${span}\n${span}\n`, "page.html"), [1, 2]);
  const styled = (name) => `const ${name} = styled.h1\`${grad} background-clip: text;\`;\n`;
  assert.deepStrictEqual(lines(styled("A") + styled("B"), "Title.tsx"), [1, 2]);
  const sass = (sel) => `${sel}\n  ${grad.slice(0, -1)}\n  -webkit-background-clip: text\n  background-clip: text\n`;
  assert.deepStrictEqual(lines(sass(".a") + sass(".b"), "theme.sass.liquid"), [3, 7]);
});

test("gradient-text leaves the text clip that hides an autofill background alone", () => {
  const flags = (src, file = "a.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "gradient-text").length;
  const clip = "-webkit-background-clip: text; -webkit-text-fill-color: #fff;";
  assert.strictEqual(flags(`input:-webkit-autofill,\ninput:-webkit-autofill:focus { ${clip} }\n`), 0);
  assert.strictEqual(flags(`input:autofill { background-clip: text; }\n`), 0);
  assert.strictEqual(flags(`.field { &:-webkit-autofill { ${clip} } }\n`, "a.scss"), 0);
  assert.strictEqual(flags(`h1 { ${clip} }\n`), 1);
  assert.strictEqual(flags(`h1, input:-webkit-autofill { ${clip} }\n`), 1);
  assert.strictEqual(flags(`h1:not(:-webkit-autofill) { ${clip} }\n`), 1);
  assert.strictEqual(flags(`input:-webkit-autofill { color: red; }\nh1 { ${clip} }\n`), 1);
  assert.strictEqual(flags(`input:-webkit-autofill { background: linear-gradient(red, blue); ${clip} }\n`), 1);
});

test("gradient-text flags a SwiftUI gradient masked by text (issue #558)", () => {
  const lines = (src) => scanSource(src, "Hero.swift", { kind: "mobile" }).filter((f) => f.rule === "gradient-text").map((f) => f.line);
  const g = "LinearGradient(colors: [.purple, .pink], startPoint: .leading, endPoint: .trailing)";
  assert.deepStrictEqual(lines(`${g}\n  .mask(Text("Pro").font(.largeTitle.bold()))\n`), [1]);
  assert.deepStrictEqual(lines("RadialGradient(gradient: Gradient(colors: [.red, .blue]), center: .center, startRadius: 0, endRadius: 100)\n  .mask(Text(\"Pro\"))\n"), [1]);
  assert.deepStrictEqual(lines(`${g}\n  .mask { Text("Pro") }\n`), [1]);
  assert.deepStrictEqual(lines(`${g}\n  .mask(alignment: .center) { Text("Pro") }\n`), [1]);
  assert.deepStrictEqual(lines("AngularGradient(gradient: Gradient(colors: [.red, .blue]), center: .center)\n  .mask(Text(\"Pro\"))\n"), [1]);
  assert.deepStrictEqual(lines("EllipticalGradient(gradient: Gradient(colors: [.red, .blue]), center: .center)\n  .mask(Text(\"Pro\"))\n"), [1]);
  // Quiet: a gradient masked by a shape, and text masked by a gradient.
  assert.deepStrictEqual(lines(`${g}\n  .mask(RoundedRectangle(cornerRadius: 12))\n`), []);
  assert.deepStrictEqual(lines(`${g}\n  .mask(Circle())\n`), []);
  assert.deepStrictEqual(lines(`Text("Pro").mask(${g})\n`), []);
});

test("a long run of variant prefixes stays fast (issues #1562, #1563 follow-up)", () => {
  // The unbounded variant chain in front of a utility was bounded in #1613, and two rules went back
  // to the unbounded form in a later refactor. A long run of "hover:" with no utility after it
  // makes the engine retry every split of the prefix.
  const src = "hover:".repeat(8000);
  const started = Date.now();
  scanSource(src, "A.tsx", { kind: "web" });
  const took = Date.now() - started;
  assert.ok(took < 500, `a long variant run took ${took} ms`);
  // The variants still count in front of the utility, and the cva variant table is still read.
  const rules = (s) => scanSource(s, "A.tsx", { kind: "web" }).map((f) => f.rule);
  assert.ok(rules('<h1 className="md:font-black">x</h1>\n').includes("heavy-weight"));
  assert.ok(rules('<div className="hover:mt-[13px]">x</div>\n').includes("off-grid-spacing"));
  assert.ok(rules('const buttonVariants = cva("bg-indigo-600")\n').includes("default-accent"));
});

test("clickable-div leaves a file of unclosed tags in linear time (issue #1562 follow-up)", () => {
  const src = '<div style="'.repeat(4000);
  const clickable = rules.find((r) => r.id === "clickable-div");
  const started = Date.now();
  clickable.find({ code: blankComments(src, "js"), stack: "js", file: "A.tsx" });
  const took = Date.now() - started;
  assert.ok(took < 100, `a file of unclosed tags took ${took} ms`);
  // A real clickable div still reports, and a button is still quiet.
  const found = (s) => scanSource(s, "A.tsx", { kind: "web" }).map((f) => f.rule);
  assert.ok(found('<div onClick={() => go()}>x</div>\n').includes("clickable-div"));
  assert.ok(!found('<button onClick={go}>x</button>\n').includes("clickable-div"));
});

test("decorative-pulse reads a long stylesheet line with no braces in linear time (issue #609)", () => {
  const pulse = rules.find((r) => r.id === "decorative-pulse");
  const find = (code) => pulse.find({ code: blankComments(code, "css"), stack: "css", file: "a.css" });
  const started = Date.now();
  assert.deepStrictEqual(find("a ".repeat(50000)), []);
  assert.ok(Date.now() - started < 500, `took ${Date.now() - started} ms`);
  // Real pulsing rules are still flagged, with or without a preceding rule.
  const rule = ".dot { animation: pulse 2s infinite; }\n@keyframes pulse { 0% { opacity: 1; } 50% { opacity: .5; } }\n";
  assert.strictEqual(find(rule).length, 1);
  assert.strictEqual(find(`a { color: red; }\n${rule}`).length, 1);
});

test("em-dash reads many dashes on one long line in linear time (issue #1417)", () => {
  const src = "export const A = () => <ul>" + "<li>Fast &mdash; and free</li>".repeat(10000) + "</ul>;\n";
  const started = Date.now();
  const found = scanSource(src, "One.tsx").filter((f) => f.rule === "em-dash");
  const took = Date.now() - started;

  assert.strictEqual(found.length, 1);
  assert.ok(took < 1000, `took ${took} ms`);
  // a dash inside a log call on the same long line is still not copy
  const logged = 'console.log("Fast \u2014 and free" + "x".repeat(1)); const a = <p>Fast &mdash; and free</p>;\n';
  assert.deepStrictEqual(scanSource(logged, "a.tsx").filter((f) => f.rule === "em-dash").map((f) => f.line), [1]);
});

test("0xRRGGBB colors are read alongside 0xFFRRGGBB", () => {
  // Issue #42: the common Swift form Color(hex: 0x7C3AED) was missed.
  const shadow = 'Text("x").shadow(color: Color(hex: 0x7C3AED), radius: 20)\n';
  assert.deepStrictEqual(scanSource(shadow, "a.swift").map((f) => f.rule), ["glow-shadow"]);
  const shadowFF = 'Text("x").shadow(color: Color(hex: 0xFF7C3AED), radius: 20)\n';
  assert.deepStrictEqual(scanSource(shadowFF, "a.swift").map((f) => f.rule), ["glow-shadow"]);
  const gradient = "LinearGradient(gradient: Gradient(colors: [Color(hex: 0x7C3AED), Color(hex: 0xEC4899)]), startPoint: .top, endPoint: .bottom)\n";
  assert.deepStrictEqual(scanSource(gradient, "a.swift").map((f) => f.rule), ["slop-gradient"]);
  // Neutral 6-digit colors stay quiet, and an 8-digit gray is not misread as pink.
  const gray = 'Text("x").shadow(color: Color(hex: 0x9CA3AF), radius: 20)\n';
  assert.deepStrictEqual(scanSource(gray, "a.swift"), []);
  const grayFF = 'Text("x").shadow(color: Color(hex: 0xFF808080), radius: 20)\n';
  assert.deepStrictEqual(scanSource(grayFF, "a.swift"), []);
});

test("hexColors reads #RRGGBBAA, #RGB and #RGBA (issue #41)", () => {
  const shadow = ".card { box-shadow: 0 0 24px #7c3aed80; }\n";
  assert.deepStrictEqual(scanSource(shadow, "a.css").map((f) => f.rule), ["glow-shadow"]);
  const gradient = ".hero { background: linear-gradient(135deg, #7c3aedcc, #a855f7cc); }\n";
  assert.deepStrictEqual(scanSource(gradient, "a.css").map((f) => f.rule), ["slop-gradient"]);
  // Short forms expand to the same colors (#73e -> #7733EE, #73e8 -> #7733EE).
  const shortShadow = ".card { box-shadow: 0 0 24px #73e8; }\n";
  assert.deepStrictEqual(scanSource(shortShadow, "a.css").map((f) => f.rule), ["glow-shadow"]);
  const shortGradient = ".hero { background: linear-gradient(135deg, #73e, #a5f); }\n";
  assert.deepStrictEqual(scanSource(shortGradient, "a.css").map((f) => f.rule), ["slop-gradient"]);
  // A black shadow with alpha stays unflagged by glow-shadow.
  const black = ".card { box-shadow: 0 0 24px #000000cc; }\n";
  assert.deepStrictEqual(scanSource(black, "a.css"), []);
  const blackShort = ".card { box-shadow: 0 0 24px #000c; }\n";
  assert.deepStrictEqual(scanSource(blackShort, "a.css"), []);
});

test("welcome-back fires with or without '!'", () => {
  const withName = "export const A = () => <h1>Welcome back, {name}</h1>;\n";
  const bare = "export const B = () => <h1>Welcome back</h1>;\n";
  assert.deepStrictEqual(scanSource(withName, "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource(bare, "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource("<Text>Welcome back!</Text>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource("<Text>Welcome back, Sarah</Text>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  // Prose that only contains the words stays quiet.
  assert.deepStrictEqual(scanSource("<p>Welcome back to the team page</p>\n", "a.tsx"), []);
  // "Nice to see you again" stands alone; "Nice to see you" needs a name (issue #1430)
  for(const src of ["<h1>Good to see you again!</h1>\n", "<h1>Nice to see you again</h1>\n", "<h1>Nice to see you, {user.name}!</h1>\n", "<h1>Good to see you, {user.name}</h1>\n"]) {
    assert.deepStrictEqual(scanSource(src, "a.tsx").map((f) => f.rule), ["welcome-back"], src);
  }

  for(const src of ["<h1>Nice to see you, everyone</h1>\n", "<p>It was nice to see you at the meetup</p>\n", "<p>Good to see you again at the meetup.</p>\n"]) {
    assert.deepStrictEqual(scanSource(src, "a.tsx"), [], src);
  }

  // A sentence after the comma is prose, not a name.
  assert.deepStrictEqual(scanSource("<p>Welcome back, we have updated the team page.</p>\n", "a.tsx"), []);
  // A closing backtick ends the greeting.
  assert.deepStrictEqual(scanSource("const title = `Welcome back`;\n", "a.ts").map((f) => f.rule), ["welcome-back"]);
  // A template literal with the name interpolated still counts.
  assert.deepStrictEqual(scanSource("const title = `Welcome back, ${name}`;\n", "a.ts").map((f) => f.rule), ["welcome-back"]);
  // A two-word name after the comma still counts.
  assert.deepStrictEqual(scanSource("<Text>Welcome back, Mary Jane</Text>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  // A comma inside a name expression is not a comma-form greeting separator.
  assert.deepStrictEqual(
    scanSource("<h1>Welcome back ${formatName(first, world)}</h1>\n", "a.tsx").map((f) => f.rule),
    ["welcome-back"],
  );
});

test("welcome-back catches time-of-day and hello greetings (issue #406)", () => {
  const src =
    "export const A = () => (\n" +
    "  <>\n" +
    "    <h1>Good morning, {user.name}</h1>\n" +
    "    <h1>{`Good ${timeOfDay}, ${name}`}</h1>\n" +
    "    <h1>Hello, {user.firstName} 👋</h1>\n" +
    "  </>\n" +
    ");\n";
  assert.deepStrictEqual(scanSource(src, "Dashboard.tsx").map((f) => f.rule), ["welcome-back", "welcome-back", "welcome-back"]);
  // A skin-tone modifier on the trailing emoji still counts.
  assert.deepStrictEqual(scanSource("<h1>Hello, {user.firstName} 👋🏽</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource("<h1>Good afternoon, Sarah</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource("<h1>Good evening, Mary Jane</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource("<h1>Hi, Sarah</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource("<h1>Hi, Sam</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  // A greeting embedded in another word stays quiet.
  assert.deepStrictEqual(scanSource("<h1>Sushi, Sam</h1>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<h1>Delhi, Sarah</h1>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<h1>Hey, {name}</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  // Prose after the comma stays quiet.
  assert.deepStrictEqual(scanSource("<p>Good morning, here is what changed overnight.</p>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<p>Hello world</p>\n", "a.tsx"), []);
  // Without a name after the comma, the new greetings stay quiet.
  assert.deepStrictEqual(scanSource("<h1>Good morning</h1>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<h1>Hello</h1>\n", "a.tsx"), []);
});

test("welcome-back stays quiet for non-names, self-introductions and log calls (issue #474)", () => {
  // Issue #474: only the real greeting on line 5 greets a returning user.
  const src =
    "<h1>Hello, World!</h1>\n" +
    "<h2>Hi, I'm Kam</h2>\n" +
    "<p>Hi, there.</p>\n" +
    '<script>console.log("Hello, World!");</script>\n' +
    "<p>Welcome back, Sarah!</p>\n";
  assert.deepStrictEqual(scanSource(src, "index.html").map((f) => f.rule), ["welcome-back"]);
  // Each quiet line on its own stays quiet.
  assert.deepStrictEqual(scanSource("<h1>Hello, World!</h1>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<h2>Hi, I'm Kam</h2>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<h2>Hi, I am Kam</h2>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<p>Hi, there.</p>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<p>Hello, everyone</p>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource("<p>Welcome back, all</p>\n", "a.tsx"), []);
  assert.deepStrictEqual(scanSource('console.log("Hello, Sarah!");\n', "a.ts"), []);
  // Near misses: a real name still fires, with or without an expression.
  assert.deepStrictEqual(scanSource("<h1>Hello, Sarah!</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
  assert.deepStrictEqual(scanSource("<h1>Hi, {name}</h1>\n", "a.tsx").map((f) => f.rule), ["welcome-back"]);
});

test("welcome-back catches a plain Welcome with a name and greetings without a comma (issue #568)", () => {
  const lines = (src, file = "Home.tsx") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "welcome-back").map((f) => f.line);

  // "Welcome, {name}" in every name form the comma branch accepts.
  for (const [src, file] of [
    ["<h1>Welcome, {user.firstName}!</h1>\n", "Home.tsx"],
    ["<h1>{`Welcome, ${user.name}`}</h1>\n", "Home.tsx"],
    ['Text("Welcome, \\(user.name)")\n', "HomeView.swift"],
    ['Text("Welcome, $name")\n', "Home.kt"],
    ['val greeting = String.format("Welcome, %1$s", name)\n', "Home.kt"],
    ["<h1>Welcome, <%= user.name %></h1>\n", "home.html.erb"],
    ["<h1>Welcome, Sarah!</h1>\n", "Home.tsx"],
    ["<h1>Welcome, Mary Jane</h1>\n", "Home.tsx"],
  ]) {
    assert.deepStrictEqual(lines(src, file), [1], src);
  }

  // No comma: only an interpolated name counts, with or without a trailing emoji.
  for (const [src, file] of [
    ["<h1>Hi {user.firstName} 👋</h1>\n", "Home.tsx"],
    ["<h1>{`Hey ${name}`}</h1>\n", "Home.tsx"],
    ['Text("Hello \\(user.name)")\n', "HomeView.swift"],
    ["<h1>Welcome {user.firstName}</h1>\n", "Home.tsx"],
    ["<h1>Welcome back {user.firstName}</h1>\n", "Home.tsx"],
    ["<h1>Good morning {user.firstName}</h1>\n", "Home.tsx"],
    ["<h1>{`Good evening ${name}`}</h1>\n", "Home.tsx"],
    ["<h1>{`Good ${timeOfDay} ${name}`}</h1>\n", "Home.tsx"],
    ['Text("Good morning \\(user.name)")\n', "HomeView.swift"],
    ['Text("Welcome back $name")\n', "Home.kt"],
    ['Text("Hi $name 👋🏽")\n', "Home.kt"],
    ["Text('Hey $name!')\n", "home.dart"],
  ]) {
    assert.deepStrictEqual(lines(src, file), [1], src);
  }

  // Near misses stay quiet.
  for (const src of [
    "<h1>Welcome to Acme</h1>\n",
    "<h1>Welcome, everyone!</h1>\n",
    "<p>Welcome, {count} new members joined</p>\n",
    "<h1>Hi there</h1>\n",
    "<p>Hello world</p>\n",
    "<p>Hi Sarah</p>\n",
    "<h1>Welcome back to Acme</h1>\n",
    "<h1>Good morning team</h1>\n",
    "<h1>Good morning</h1>\n",
    'console.log(`Welcome, ${user.name}`);\n',
    'console.log(`Hi ${user.name}`);\n',
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});
test("welcome-back catches greetings with there (issue #1108)", () => {

  // Helper function
  const lines = (src, file = "Dashboard.tsx") =>
    scanSource(src, file, { kind: "web" })
      .filter((f) => f.rule === "welcome-back")
      .map((f) => f.line);

  // Positive cases
  assert.deepStrictEqual(lines("<h1>Hi there, Mary</h1>\n"), [1]);
  assert.deepStrictEqual(lines("<h1>Hi there, {user.name}</h1>\n"), [1]);
  //Swift interpolation
  assert.deepStrictEqual(lines("<h1>Hello there, \\(name)</h1>\n"), [1]);
  //kotlin/dart interpolation
  assert.deepStrictEqual(lines("<h1>Hey there, ${name}</h1>\n"), [1]);
  assert.deepStrictEqual(lines("<h1>Hi there, ${name}</h1>\n"), [1]);
  //inline element wrapping the name
  assert.deepStrictEqual(
  lines("<h1>Hello there, <strong>{name}</strong></h1>\n"),[1]);

  assert.deepStrictEqual(lines("<h1>Hey there, Sam</h1>\n"), [1]);
  assert.deepStrictEqual(lines("<h1>Hello there, Sarah</h1>\n"), [1]);

  // Negative cases
  assert.deepStrictEqual(lines("<h1>Hi there</h1>\n"), []);
  assert.deepStrictEqual(lines("<h1>Hi there!</h1>\n"), []);
  assert.deepStrictEqual(
    lines("<p>Hi there, here is what changed overnight.</p>\n"),
    []
  );

});

test("welcome-back catches a name wrapped in an inline element after the comma (issue #828)", () => {
  const lines = (src, file = "Home.tsx") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "welcome-back").map((f) => f.line);

  // A bold, italic or span-wrapped name after the comma counts, as in JSX and Vue.
  for (const [src, file] of [
    ["export const A = ({ user }) => <h1>Welcome back, <strong>{user.firstName}</strong></h1>;\n", "Home.tsx"],
    ["export const B = ({ user }) => <h1>Hello, <span className=\"font-semibold\">{user.firstName}</span>!</h1>;\n", "Home.tsx"],
    ["<template>\n  <h1>Welcome back, <b>{{ user.name }}</b></h1>\n</template>\n", "Home.vue"],
  ]) {
    assert.deepStrictEqual(lines(src, file).length, 1, src);
  }

  // The element holds prose, not a name: stays quiet.
  assert.deepStrictEqual(lines("<p>Welcome back, <Link href=\"/changes\">see what changed</Link></p>\n"), [], "Link near miss");
  assert.deepStrictEqual(lines('<h1>Hello, <span title=">">{user.name}</span>!</h1>\n').length, 1, "quoted > in opening tag");
  assert.deepStrictEqual(lines('<h1>Hello, <span\n  title={count > 1 ? "many" : "one"}>{user.name}</span>!</h1>\n').length, 1, "multiline expression attribute");
  assert.deepStrictEqual(lines("<h1>Hello, <span>Sarah!</span></h1>\n").length, 1, "punctuation inside wrapper");
  assert.deepStrictEqual(lines("<h1>Hello, <span>{name} 👋 </span></h1>\n").length, 1, "emoji inside wrapper");
  assert.deepStrictEqual(lines("<h1>Hello, <span>{{ user.name }}\n !</span></h1>\n").length, 1, "Vue braces and whitespace inside wrapper");
  assert.deepStrictEqual(lines("<h1>Hello, {pickName(user, <span>Sam</span>)}!</h1>\n").length, 1, "wrapper-like tag inside name expression");
  assert.deepStrictEqual(lines("<h1>Welcome back, <span>{user.name}</span> we have updated the team page.</h1>\n"), [], "prose after close tag");
  assert.deepStrictEqual(lines("<h1>Welcome back, <span-notice>{user.name}</span-notice></h1>\n"), [], "partial element name");
  assert.deepStrictEqual(lines("<h1>Welcome back, <span>World</span></h1>\n"), [], "generic greeting word in inline tag");
});

test("welcome-back catches a name concatenated after the comma", () => {
  const lines = (src, file) =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "welcome-back").map((f) => f.line);

  for (const [src, file] of [
    ['const title = "Welcome back, " + user.name;\n', "Home.tsx"],
    ['Text("Welcome back, " + user.name)\n', "HomeScreen.kt"],
    ["Text('Welcome back, ' + user.name)\n", "home_screen.dart"],
    ['Text("Welcome back, " + user.name)\n', "HomeView.swift"],
    ['const title = "Hi, " + name;\n', "Home.tsx"],
    ['const title = "Good morning, " + user.firstName;\n', "Home.tsx"],
    ['const title = "Nice to see you, " + user.name;\n', "Home.tsx"],
    ['const title = "Good to see you again, " + user.name;\n', "Home.tsx"],
    ['const title = "Hola, " + user.name;\n', "Home.tsx"],
    ['const title = "Bentornato, " + user.name;\n', "Home.tsx"],
    ['const title = "Bem-vindo de volta, " + user.name;\n', "Home.tsx"],
    ['val title = "Hi, " + name\nText(title)\n', "HomeScreen.kt"],
  ]) {
    assert.deepStrictEqual(lines(src, file), [1], src);
  }

  assert.deepStrictEqual(lines('const note = "Welcome back, " + "we have updated the team page.";\n', "Home.tsx"), []);
  assert.deepStrictEqual(lines('console.log("Welcome back, " + user.name);\n', "Home.tsx"), []);
});

test("XML ignore comments work", () => {
  const src = '<resources>\n  <!-- unslop-anything-ignore template-theme -->\n  <color name="purple_500">#6200EE</color>\n</resources>\n';
  assert.deepStrictEqual(scanSource(src, "colors.xml"), []);
});

test("project config is found above the scan target", () => {
  const fs = require("fs");
  const os = require("os");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-"));
  fs.mkdirSync(path.join(root, ".unslop-anything"));
  fs.writeFileSync(path.join(root, ".unslop-anything", "config.json"), JSON.stringify({ ignoreRules: ["oops-error"] }));
  fs.mkdirSync(path.join(root, "src", "screens"), { recursive: true });
  fs.writeFileSync(path.join(root, "src", "screens", "A.ts"), 'const a = "Oops";\n');
  try {
    assert.deepStrictEqual(scan([path.join(root, "src", "screens")]).findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function detectWithConfig(config) {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-"));
  const target = path.join(root, "src");
  const file = path.join(target, ".unslop-anything", "config.json");
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, config);
    // A valid ancestor config must not mask errors in the nearer config.
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    fs.writeFileSync(path.join(root, ".unslop-anything", "config.json"), "{}");
    fs.writeFileSync(path.join(target, "styles.css"), ".card { transition: all 0.3s; }\n");
    const run = spawnSync(process.execPath,
      [path.join(__dirname, "..", "cli", "install.js"), "detect", "--json", target],
      { cwd: root, encoding: "utf8" });
    assert.ifError(run.error);
    return { ...run, file };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("project config syntax errors stop the detector", () => {
  const run = detectWithConfig('{ "ignoreRules": ["transition-all"], }');
  assert.strictEqual(run.status, 1);
  assert.ok(run.stderr.includes(run.file));
  assert.match(run.stderr, /Could not parse config/);
  assert.strictEqual(run.stdout, "");
});

test("project config rejects unknown rule IDs", () => {
  const run = detectWithConfig('{ "ignoreRules": ["transition-al"] }');
  assert.strictEqual(run.status, 1);
  assert.ok(run.stderr.includes(run.file));
  assert.match(run.stderr, /Unknown rule: transition-al\. See --list-rules\./);
  assert.strictEqual(run.stdout, "");
});

test("a config from before the rename is still read", () => {
  const fs = require("fs");
  const os = require("os");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-"));
  fs.mkdirSync(path.join(root, ".unslopovich"));
  fs.writeFileSync(path.join(root, ".unslopovich", "config.json"), JSON.stringify({ ignoreRules: ["oops-error"] }));
  fs.mkdirSync(path.join(root, "src", "screens"), { recursive: true });
  fs.writeFileSync(path.join(root, "src", "screens", "A.ts"), 'const a = "Oops";\n');
  try {
    assert.deepStrictEqual(scan([path.join(root, "src", "screens")]).findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("an unreadable file makes the scan fail, not pass", () => {
  const fs = require("fs");
  const os = require("os");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-"));
  const file = path.join(root, "A.ts");
  fs.writeFileSync(file, "const a = 1;\n");
  fs.writeFileSync(path.join(root, "B.ts"), "const b = 1;\n");
  const read = fs.readFileSync;
  fs.readFileSync = (f, ...rest) => {
    if (f === file) throw Object.assign(new Error("EACCES"), { code: "EACCES" });
    return read(f, ...rest);
  };
  const err = console.error;
  const log = console.log;
  let errors = "";
  console.error = (s) => (errors += s);
  console.log = () => {};
  try {
    assert.strictEqual(main([file]), 1);
    errors = "";
    assert.strictEqual(main([root]), 1);
    assert.match(errors, /Could not read 1 file\(s\)/);
  } finally {
    fs.readFileSync = read;
    console.error = err;
    console.log = log;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a scan that reads zero files fails instead of passing", () => {
  const fs = require("fs");
  const os = require("os");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-"));
  // Objective-C / Java only: no supported source files under this folder.
  fs.writeFileSync(path.join(root, "main.m"), "#import <Foundation/Foundation.h>\nint main() { return 0; }\n");
  fs.writeFileSync(path.join(root, "App.java"), "public class App {}\n");
  const err = console.error;
  const log = console.log;
  let errOut = "";
  let out = "";
  console.error = (s) => (errOut += s);
  console.log = (s) => (out += s);
  try {
    const result = scan([root]);
    assert.strictEqual(result.filesScanned, 0);
    assert.match(result.message, /No supported source files under/);
    assert.ok(result.message.includes(root));
    assert.strictEqual(main([root]), 1);
    assert.match(errOut, /No supported source files under/);
    errOut = "";
    out = "";
    assert.strictEqual(main([root, "--json"]), 1);
    const parsed = JSON.parse(out);
    assert.strictEqual(parsed.filesScanned, 0);
    assert.match(parsed.message, /No supported source files under/);
    assert.ok(parsed.message.includes(".swift"));
  } finally {
    console.error = err;
    console.log = log;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("web slop is caught", () => {
  const found = new Set(scan([path.join(fixtures, "slop", "web")]).findings.map((f) => f.rule));
  for (const id of [
    "slop-gradient", "gradient-text", "tracked-caps-label", "unverified-claim", "img-no-alt", "decorative-pulse",
    "clickable-div", "transition-all", "hover-scale", "icon-tile", "focus-removed", "zoom-disabled", "reduced-motion",
    "placeholder-label", "nested-cards", "entrance-everywhere",
  ]) assert.ok(found.has(id), `missing ${id}`);
});

test("Vue, Svelte and Astro slop is caught", () => {
  for (const file of ["Pricing.vue", "Card.svelte", "Hero.astro"]) {
    const found = rulesIn(path.join("web", file));
    for (const id of ["clickable-div", "img-no-alt", "transition-all"]) {
      assert.ok(found.has(id), `${file} missing ${id}`);
    }
  }
});

const TEMPLATE_FILES = ["page.blade.php", "page.html.erb", "page.twig", "page.njk", "page.liquid", "page.hbs", "page.handlebars", "page.ejs", "page.html.heex"];

test("server-rendered templates are scanned as web", () => {
  const src = '<div class="bg-gradient-to-r from-purple-500 to-pink-500">x</div>\n';
  for (const file of [...TEMPLATE_FILES, "PAGE.BLADE.PHP", "PAGE.HEEX"]) {
    const rules = scanSource(src, file).map((f) => f.rule);
    assert.ok(rules.includes("slop-gradient"), `${file} missing slop-gradient`);
  }
  // A bare .php or .erb file is not necessarily markup, so it stays unsupported.
  for (const file of ["helpers.php", "page.erb", "notes.php.erb", ".blade.php"]) {
    assert.deepStrictEqual(scanSource(src, file), [], file);
  }
});

test("template comments are blanked like HTML comments (issue #472)", () => {
  const cases = [
    ["page.blade.php", "{{-- <p>Oops! Something went wrong</p> --}}"],
    ["page.twig", "{# <p>Oops! Something went wrong</p> #}"],
    ["page.njk", "{#\n<p>Oops! Something went wrong</p>\n#}"],
    ["page.hbs", "{{!-- <p>Oops! Something went wrong</p> --}}"],
    ["page.handlebars", "{{! <p>Oops! Something went wrong</p> }}"],
    ["page.ejs", "<%# <p>Oops! Something went wrong</p> %>"],
    ["page.html.erb", "<%# <p>Oops! Something went wrong</p> %>"],
    ["page.html.heex", "<%!--\n<p>Oops! Something went wrong</p>\n--%>"],
    ["page.liquid", "{% comment %}\n<p>Oops! Something went wrong</p>\n{% endcomment %}"],
    ["page.liquid", "{%- comment -%} <p>Oops! Something went wrong</p> {%- endcomment -%}"],
    ["page.liquid", "{% # <p>Oops! Something went wrong</p> %}"],
    ["page.liquid", "{%# <p>Oops! Something went wrong</p> -%}"],
  ];
  for (const [file, comment] of cases) {
    const quiet = scanSource(`${comment}\n<p>Saved.</p>\n`, file).filter((f) => f.rule === "oops-error");
    assert.deepStrictEqual(quiet, [], file);
    const loud = scanSource(`${comment}\n<p>Oops! Something went wrong</p>\n`, file).filter((f) => f.rule === "oops-error");
    assert.deepStrictEqual(loud.map((f) => f.line), [comment.split("\n").length + 1], file);
  }
  // Other Liquid tags are not comments, and an unclosed comment blanks nothing.
  const liquid = (src) => scanSource(src, "page.liquid").filter((f) => f.rule === "oops-error").map((f) => f.line);
  assert.deepStrictEqual(liquid("{% if error %}\n<p>Oops! Something went wrong</p>\n{% endif %}\n"), [2]);
  assert.deepStrictEqual(liquid("{% comment %}\n<p>Oops! Something went wrong</p>\n"), [2]);
});

test("a directory scan reads server-rendered templates and skips bare .php", () => {
  const root = fs.mkdtempSync(path.join(require("os").tmpdir(), "unslop-templates-"));
  try {
    const src = '<div class="bg-gradient-to-r from-purple-500 to-pink-500">x</div>\n';
    for (const file of TEMPLATE_FILES) fs.writeFileSync(path.join(root, file), src);
    fs.writeFileSync(path.join(root, "helpers.php"), src);
    fs.writeFileSync(path.join(root, "mail.erb"), src);
    const result = scan([root]);
    assert.strictEqual(result.filesScanned, TEMPLATE_FILES.length);
    const flagged = new Set(result.findings.filter((f) => f.rule === "slop-gradient").map((f) => path.basename(f.file)));
    assert.deepStrictEqual([...flagged].sort(), [...TEMPLATE_FILES].sort());
    const helpers = scan([path.join(root, "helpers.php")]);
    assert.strictEqual(helpers.filesScanned, 0);
    assert.match(helpers.message, /\.blade\.php/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("JS comments inside Vue, Svelte and Astro script blocks are ignored", () => {
  for (const file of ["Pricing.vue", "Card.svelte", "Hero.astro"]) {
    const found = rulesIn(path.join("web", file));
    assert.ok(!found.has("oops-error"), `${file} flagged oops-error`);
  }
});

test("Ionic drawer-nav fires on a universal scan", () => {
  const found = new Set(
    scan([path.join(fixtures, "slop", "web", "Ionic.html")], { platform: "universal" }).findings.map((f) => f.rule),
  );
  assert.ok(found.has("drawer-nav"), "missing drawer-nav");
  assert.ok(found.has("nested-cards"), "missing nested-cards");
});

test("clean web fixtures produce no findings", () => {
  const { findings, filesScanned } = scan([path.join(fixtures, "clean-web")]);
  assert.strictEqual(filesScanned, 6);
  assert.deepStrictEqual(findings, []);
});

test("hover-only detects Tailwind hover reveals on mobile", () => {
  const samples = [
    '<span className="opacity-0 group-hover:opacity-100">Delete</span>',
    '<span className="hidden group-hover:block">Edit</span>',
    '<span className="hidden group-hover:inline-flex">Edit</span>',
    '<span className="hidden group-hover:grid">Edit</span>',
    '<span className="invisible peer-hover:visible">More actions</span>',
    // A hover reveal is as often a transform as an opacity (issue #499).
    '<span className="translate-y-2 group-hover:translate-y-0">Lift</span>',
    '<span className="scale-95 group-hover:scale-100">Grow</span>',
    '<span className="rotate-6 group-hover:rotate-0">Straighten</span>',
    // The pair may sit in different strings of one cn() / clsx() call, or in a template literal (#1423).
    '<span className={cn("opacity-0", "group-hover:opacity-100")}>Delete</span>',
    '<span className={clsx("translate-y-2", "group-hover:translate-y-0")}>Lift</span>',
    '<span className={`opacity-0 group-hover:opacity-100`}>Delete</span>',
    // A brace inside a regex in the expression does not hide the closing brace (#1468 review).
    '<span className={cn("opacity-0", /{/.test(value) && "group-hover:opacity-100")}>Delete</span>',
    // One ternary branch still pairs with the cn() arguments around it.
    '<span className={cn("opacity-0", isOpen ? "group-hover:opacity-100" : "")}>Delete</span>',
    '<span className={isOpen ? "opacity-0 group-hover:opacity-100" : "opacity-100"}>Delete</span>',
    // Stacked variants and arbitrary zero translate resets.
    '<span className="opacity-0 md:hover:opacity-100">Delete</span>',
    '<span className="translate-y-2 hover:translate-y-[0px]">Lift</span>',
  ];

  for (const src of samples) {
    assert.ok(
      scanSource(src, "a.tsx", { kind: "mobile" }).some((f) => f.rule === "hover-only"),
      `expected hover-only for: ${src}`,
    );
  }
});

test("hover-only reads a hover reveal written in @apply (issue #1663)", () => {
  const lines = (src) => scanSource(src, "a.css", { kind: "mobile" }).filter((f) => f.rule === "hover-only").map((f) => f.line);
  // A Tailwind sheet writes the same reveal through @apply, in a :hover rule or a group-hover class.
  assert.deepStrictEqual(lines(".card { @apply opacity-0 group-hover:opacity-100; }\n"), [1]);
  assert.deepStrictEqual(lines(".card { @apply hidden group-hover:block; }\n"), [1]);
  // One half alone is not a reveal, and the attribute form still reports.
  assert.deepStrictEqual(lines(".card { @apply opacity-0; }\n"), []);
  assert.deepStrictEqual(lines('<span className="opacity-0 group-hover:opacity-100">x</span>\n'), [1]);
  // A named group resets the same axis, and a reset on the other axis does not (review).
  assert.deepStrictEqual(lines('<div className="translate-y-2 group-hover/card:translate-y-0">x</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="translate-y-2 group-hover/card:translate-x-0">x</div>\n'), []);
});

test("hover-only reports a Tailwind hover reveal on the line of its class attribute", () => {
  const src = '<div>\n  <span\n    className="opacity-0 group-hover:opacity-100">Delete</span>\n</div>\n';
  assert.deepStrictEqual(scanSource(src, "a.tsx", { kind: "mobile" }).filter((f) => f.rule === "hover-only").map((f) => f.line), [3]);
});

test("hover-only ignores ordinary Tailwind hover styles", () => {
  const src = '<span className="bg-blue-500 hover:bg-blue-600">Edit</span>';
  // A transform that does not go back to rest is not the reveal either.
  assert.deepStrictEqual(
    scanSource('<span className="translate-y-2 group-hover:scale-105">x</span>', "a.tsx", { kind: "mobile" }).filter((f) => f.rule === "hover-only").map((f) => f.rule),
    [],
  );
  // A translate on one axis is not reset by the other (#499 review).
  assert.deepStrictEqual(
    scanSource('<span className="translate-y-2 group-hover:translate-x-0">x</span>', "a.tsx", { kind: "mobile" }).filter((f) => f.rule === "hover-only").map((f) => f.rule),
    [],
  );
  // The same holds across the strings of one call (#1423).
  assert.deepStrictEqual(
    scanSource('<span className={cn("translate-y-2", "group-hover:translate-x-0")}>x</span>', "a.tsx", { kind: "mobile" }).filter((f) => f.rule === "hover-only").map((f) => f.rule),
    [],
  );
  // The two sides of a ternary are mutually exclusive: neither branch carries both classes,
  // in a bare expression, inside one cn() call, or in a template interpolation (#1468 review).
  for (const mutuallyExclusive of [
    '<span className={isOpen ? "opacity-0" : "group-hover:opacity-100"}>x</span>',
    '<div :class="isOpen ? \'opacity-0\' : \'group-hover:opacity-100\'">x</div>',
    '<span className={cn(isOpen ? "opacity-0" : "group-hover:opacity-100")}>x</span>',
    '<span className={`${isOpen ? "opacity-0" : "group-hover:opacity-100"}`}>x</span>',
    '<span className={a ? "opacity-0" : b ? "group-hover:opacity-100" : "x"}>x</span>',
  ]) {
    assert.deepStrictEqual(
      scanSource(mutuallyExclusive, "a.tsx", { kind: "mobile" }).filter((f) => f.rule === "hover-only").map((f) => f.rule),
      [],
      mutuallyExclusive,
    );
  }
  assert.deepStrictEqual(scanSource(src, "a.tsx", { kind: "mobile" }).map((f) => f.rule), []);
});

test("Tailwind hover reveals stay quiet on web projects", () => {
  const src = '<span className="opacity-0 group-hover:opacity-100">Delete</span>';
  assert.deepStrictEqual(scanSource(src, "a.tsx", { kind: "web" }).map((f) => f.rule), []);
});

test("mobile-only rules stay quiet on web projects", () => {
  const found = new Set(scan([path.join(fixtures, "slop", "web")]).findings.map((f) => f.rule));
  assert.ok(!found.has("hover-only"));
  const src = '<a onMouseEnter={x}>Docs</a>\nconst Nav = createDrawerNavigator();\n';
  assert.deepStrictEqual(scanSource(src, "a.tsx", { kind: "web" }).map((f) => f.rule), []);
  assert.deepStrictEqual(scanSource(src, "a.tsx", { kind: "mobile" }).map((f) => f.rule).sort(), ["drawer-nav", "hover-only"]);
  assert.deepStrictEqual(scanSource(src, "a.tsx", { kind: "universal" }).map((f) => f.rule), ["drawer-nav"]);
});

test("hover-only does not combine classes from separate elements", () => {
  const src = `
    <span className="opacity-0">Delete</span>
    <span className="group-hover:opacity-100">Actions</span>
  `;
  assert.deepStrictEqual(scanSource(src, "a.tsx", { kind: "mobile" }).map((f) => f.rule), []);
  assert.deepStrictEqual(
    scanSource("<div [ngClass]=\"{ 'opacity-0 group-hover:opacity-100': active }\">x</div>\n", "card.component.html", { kind: "mobile" }).map((f) => f.rule),
    ["hover-only"],
  );
});

test("hover-only stays quiet when :hover sits inside @media (hover: hover) (issue #455)", () => {
  const lines = (src) => scanSource(src, "a.css", { kind: "mobile" }).filter((f) => f.rule === "hover-only").map((f) => f.line);
  assert.deepStrictEqual(lines("@media (hover: hover) {\n  .row:hover { color: blue; }\n}\n"), []);
  assert.deepStrictEqual(lines("@media (hover:hover) {\n  .row:hover { color: blue; }\n}\n"), []);
  assert.deepStrictEqual(lines(".row:hover { color: blue; }\n"), [1]);
});

test("--platform overrides the detected project kind", () => {
  const found = new Set(scan([path.join(fixtures, "slop", "web")], { platform: "mobile" }).findings.map((f) => f.rule));
  assert.ok(found.has("hover-only"));
});

test("the installer replaces a skill folder from before the rename", () => {
  const fs = require("fs");
  const os = require("os");
  const { execFileSync } = require("child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-install-"));
  fs.mkdirSync(path.join(dir, "unslopovich"));
  fs.writeFileSync(path.join(dir, "unslopovich", "SKILL.md"), "---\nname: unslopovich\n---\n");
  fs.mkdirSync(path.join(dir, "other"));
  try {
    execFileSync(process.execPath, [path.join(__dirname, "..", "cli", "install.js"), "--dir", dir]);
    assert.ok(fs.existsSync(path.join(dir, "unslop-anything", "SKILL.md")));
    assert.ok(!fs.existsSync(path.join(dir, "unslopovich")));
    assert.ok(fs.existsSync(path.join(dir, "other")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the installer refuses to install into the folder it installs from", () => {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  // A copy of the package, so a failure cannot delete files from this checkout.
  const pkg = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-pkg-"));
  try {
    fs.cpSync(path.join(__dirname, "..", "cli"), path.join(pkg, "cli"), { recursive: true });
    fs.cpSync(path.join(__dirname, "..", "skills"), path.join(pkg, "skills"), { recursive: true });
    const before = fs.readdirSync(path.join(pkg, "skills", "unslop-anything")).sort();
    fs.symlinkSync(path.join(pkg, "skills"), path.join(pkg, "link"), "junction");
    const dirs = ["skills", "./skills/../skills", "link"];
    // On a case-insensitive file system, another spelling is the same folder.
    if (fs.existsSync(path.join(pkg, "SKILLS"))) dirs.push("SKILLS");
    for (const dir of dirs) {
      const run = spawnSync(process.execPath, [path.join("cli", "install.js"), "--dir", dir], { cwd: pkg, encoding: "utf8" });
      assert.strictEqual(run.status, 1);
      assert.match(run.stderr, /nothing to install/);
      assert.deepStrictEqual(fs.readdirSync(path.join(pkg, "skills", "unslop-anything")).sort(), before);
      assert.ok(fs.existsSync(path.join(pkg, "skills", "unslop-anything", "SKILL.md")));
    }
  } finally {
    fs.rmSync(pkg, { recursive: true, force: true });
  }
});

test("an arrow function in an attribute does not end the tag for clickable-div and img-no-alt", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<div onClick={() => go()} role="button" tabIndex={0}>x</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<img src={src} onError={() => setBroken(true)} alt="Avatar" />\n'), []);
  // Still reported when the attribute really is missing.
  assert.deepStrictEqual(rulesFor("<div onClick={() => go()}>x</div>\n"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor("<img src={src} onError={() => setBroken(true)} />\n"), ["img-no-alt"]);
});

test("img-no-alt reads MUI's Avatar src", () => {
  const rulesFor = (src) => scanSource(src, "Profile.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Avatar src="/a.png" />\n'), ["img-no-alt"]);
  // Initials draw no picture, and an alt is the label.
  assert.deepStrictEqual(rulesFor("<Avatar>AD</Avatar>\n"), []);
  assert.deepStrictEqual(rulesFor('<Avatar src="/a.png" alt="Ada" />\n'), []);
});

test("img-no-alt flags Next.js <Image> without alt, and ignores <ImageGallery>", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // Flagged: the exact line from the issue.
  assert.deepStrictEqual(rulesFor('<Image src="/a.png" width={10} height={10} />\n'), ["img-no-alt"]);
  // Unflagged: alt present, and the existing spread exception carries over.
  assert.deepStrictEqual(rulesFor('<Image src="/a.png" alt="Team photo" />\n'), []);
  assert.deepStrictEqual(rulesFor('<Image src="/a.png" {...props} />\n'), []);
  // A component that merely starts with the letters must not match.
  assert.deepStrictEqual(rulesFor("<ImageGallery items={items} />\n"), []);
  assert.deepStrictEqual(rulesFor("<Image source={logo} accessibilityLabel=\"Logo\" />\n"), []);
});

test("img-no-alt flags alt={undefined} on <img> and next/image <Image> (issue #975)", () => {
  const rulesFor = (src) => scanSource(src, "Pics.tsx").map((f) => f.rule);
  // Flagged: alt={undefined} (including with inner whitespace) renders no alt attribute in JSX.
  assert.deepStrictEqual(rulesFor('<img src="/a.png" alt={undefined} />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="/a.png" alt={ undefined } />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="/a.png" alt={"   "} />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="/a.png" alt={`   `} />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<Image src="/b.png" alt={undefined} width={40} height={40} />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<Image src="/b.png" alt={ undefined } width={40} height={40} />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" image="/c.png" alt={undefined} />\n'), ["img-no-alt"]);
  // Unflagged: empty string, dynamic expressions that may yield a value, and spreads.
  assert.deepStrictEqual(rulesFor('<img src="/d.png" alt="" />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="/d.png" alt={""} />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="/d.png" alt={alt} />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="/d.png" alt={photo.alt} />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="/d.png" alt={ready ? "Chart" : undefined} />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="/d.png" {...props} />\n'), []);
  // Plain HTML does not evaluate brace expressions, so unquoted alt={undefined} is a literal value.
  assert.deepStrictEqual(scanSource('<img src="/e.png" alt={undefined}>\n', "page.html", { kind: "web" }).map((f) => f.rule), []);
  // Svelte and Astro evaluate brace expressions the same way as JSX.
  assert.deepStrictEqual(scanSource('<img src="/f.png" alt={undefined} />\n', "Card.svelte", { kind: "web" }).map((f) => f.rule), ["img-no-alt"]);
  assert.deepStrictEqual(scanSource('<img src="/f2.png" alt={undefined}Chart />\n', "Card.svelte", { kind: "web" }).map((f) => f.rule), []);
  assert.deepStrictEqual(scanSource('<img src="/g.png" alt={undefined} />\n', "Hero.astro", { kind: "web" }).map((f) => f.rule), ["img-no-alt"]);
});

test("img-no-alt leaves an <img> named as an example in a sentence alone", () => {
  const lines = (src, file = "rules.ts") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  assert.deepStrictEqual(lines(String.raw`const rule = "pictures go inside the content as <img src=\"...\"> where they should appear";` + "\n"), []);
  assert.deepStrictEqual(lines("const rule = 'pictures go inside the content as <img src=\"...\"> where they should appear';\n"), []);
  assert.deepStrictEqual(lines("const help = `use it as the src of an <img> in the content`;\n"), []);
  assert.deepStrictEqual(lines('<p><img src="logo.png" /></p>\n', "index.html"), [1]);
  assert.deepStrictEqual(lines('<img src="..." class="logo" />\n', "index.html"), [1]);
  assert.deepStrictEqual(lines("const html = `<img src=\"${logo}\" width=\"60\" />`;\n"), [1]);
  assert.deepStrictEqual(lines("const img = $('<img>').attr('src', url);\n"), [1]);
  assert.deepStrictEqual(lines("document.body.innerHTML = `<img>`;\n"), [1]);
  assert.deepStrictEqual(lines("el.innerHTML = 'see <img />';\n"), [1]);
});

test("img-no-alt flags MUI <CardMedia component=\"img\"> without alt (issue #714)", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // Flagged: component="img" renders a plain <img>, on one line, across lines, or as {"img"}.
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" height="140" image="/paella.jpg" />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<CardMedia\n  component="img"\n  height="140"\n  image="/paella.jpg"\n/>\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<CardMedia component={"img"} image="/paella.jpg" />\n'), ["img-no-alt"]);
  // Unflagged: alt present (even empty or an expression), a spread, or an ARIA opt-out.
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" image="/paella.jpg" alt="Paella dish" />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" image="/paella.jpg" alt="" />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" image="/paella.jpg" alt={title} />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" {...props} />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" image="/paella.jpg" role="presentation" />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" image="/paella.jpg" aria-label="Paella dish" />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="img" image="/paella.jpg" aria-hidden="true" />\n'), []);
  // Unflagged: without component it renders a div with a background image; video and iframe are not images.
  assert.deepStrictEqual(rulesFor('<CardMedia sx={{ height: 140 }} image="/paella.jpg" title="Paella" />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="video" src="/clip.mp4" controls />\n'), []);
  assert.deepStrictEqual(rulesFor('<CardMedia component="iframe" src="https://example.com" />\n'), []);
});

test("img-no-alt flags BootstrapVue images without alt (issue #1200)", () => {
  const altLines = (src) => scanSource(`<template>${src}</template>\n`, "Team.vue", { kind: "web" })
    .filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  for (const tag of ["b-img", "b-img-lazy", "BImg"]) {
    assert.deepStrictEqual(altLines(`<${tag} src="/team.jpg" />`), [1], tag);
    assert.deepStrictEqual(altLines(`<${tag} src="/team.jpg" alt="Our team" />`), [], tag);
    assert.deepStrictEqual(altLines(`<${tag} src="/team.jpg" :alt="teamCaption" />`), [], tag);
  }
  assert.deepStrictEqual(altLines('<b-img-placeholder src="/team.jpg" />'), []);
});

test("img-no-alt flags <input type=\"image\"> without alt (issue #784)", () => {
  const lines = (src, file = "search.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  assert.deepStrictEqual(lines('<form action="/search">\n  <input type="search" name="q" aria-label="Search" />\n  <input type="image" src="/icons/search.svg" />\n</form>\n'), [3]);
  assert.deepStrictEqual(lines('<input type=image src="/a.svg">\n'), [1]);
  assert.deepStrictEqual(lines("<input type='image' src='/a.svg'>\n"), [1]);
  assert.deepStrictEqual(lines('<input TYPE="IMAGE" src="/a.svg">\n'), [1]);
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" />\n', "Search.tsx"), [1]);
  assert.deepStrictEqual(lines('<input type={"image"} src="/a.svg" />\n', "Search.tsx"), [1]);
  assert.deepStrictEqual(lines("<input type={'image'} src='/a.svg' />\n", "Search.tsx"), [1]);
  assert.deepStrictEqual(lines('<input type={`image`} src="/a.svg" />\n', "Search.tsx"), [1]);
  // The same exceptions as <img>: alt (also empty or bound), aria-label, aria-labelledby, a spread.
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" alt="Search">\n'), []);
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" alt="">\n'), []);
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" :alt="label">\n', "Search.vue"), []);
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" [alt]="label">\n', "search.component.html"), []);
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" aria-label="Search">\n'), []);
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" aria-labelledby="search-label">\n'), []);
  assert.deepStrictEqual(lines('<input type="image" src="/a.svg" {...props} />\n', "Search.tsx"), []);
  // Other inputs stay quiet.
  assert.deepStrictEqual(lines('<input type="submit" value="Search">\n'), []);
  assert.deepStrictEqual(lines('<input type="text" name="q">\n'), []);
  assert.deepStrictEqual(lines('<input name="q">\n'), []);
  assert.deepStrictEqual(lines('<input data-type="image" type="text">\n'), []);
});

test("img-no-alt reads a React Native Image and keeps a hidden image quiet", () => {
  const rn = 'import { Image, Avatar } from "react-native";\n';
  const lines = (src, file = "a.tsx", kind = "mobile") => scanSource(src, file, { kind }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  assert.deepStrictEqual(lines(rn + '<Image source={require("./a.png")} style={{ width: 40, height: 40 }} />\n'), [2]);
  assert.deepStrictEqual(lines(rn + '<Image source={{ uri: user.avatar }} />\n'), [2]);
  // The label React Native reads is accessibilityLabel.
  assert.deepStrictEqual(lines(rn + '<Image source={{ uri: u }} accessibilityLabel="Avatar" />\n'), []);
  // An image hidden from assistive tech on purpose is not missing alt.
  assert.deepStrictEqual(lines(rn + '<Image source={{ uri: u }} accessible={false} />\n'), []);
  assert.deepStrictEqual(lines(rn + '<Image source={{ uri: u }} importantForAccessibility="no" />\n'), []);
  assert.deepStrictEqual(lines(rn + '<Image source={{ uri: u }} accessibilityElementsHidden />\n'), []);
  // expo-image's Image reads the same way (issue #1420)
  const expo = 'import { Image } from "expo-image";\n';
  assert.deepStrictEqual(lines(expo + '<Image source={{ uri }} style={{ width: 48, height: 48 }} />\n'), [2]);
  for(const attr of ['accessibilityLabel="Avatar"', 'alt="Avatar"', "accessible={false}"]) {
    assert.deepStrictEqual(lines(expo + `<Image source={{ uri }} ${attr} />\n`), [], attr);
  }

  // alt={undefined} is no alt, and alt="" stays decoration.
  assert.deepStrictEqual(lines(rn + '<Image source={{ uri: u }} alt={undefined} />\n'), [2]);
  assert.deepStrictEqual(lines('<img src={a} alt={undefined} />\n', "a.tsx", "web"), [1]);
  assert.deepStrictEqual(lines('<img src={a} alt="" />\n', "a.tsx", "web"), []);
  assert.deepStrictEqual(lines('<img src={a} accessible={false} />\n', "a.tsx", "web"), [1]);
  // AMP renders an <img> too.
  assert.deepStrictEqual(lines('<amp-img src="/a.png" width="600" height="400"></amp-img>\n', "a.html", "web"), [1]);
});

test("img-no-alt flags TDesign <t-image> and <TImage> without alt, and ignores <t-image-viewer>", () => {
  const rulesFor = (src) => scanSource(src, "Cover.vue").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image src="/cover.png" fit="cover" />\n</template>\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<template>\n  <TImage src="/cover.png" />\n</template>\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image src="/cover.png" alt="Cover" />\n</template>\n'), []);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image src="/cover.png" alt="" />\n</template>\n'), []);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image src="/cover.png" :alt="title" />\n</template>\n'), []);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image src="/cover.png" :alt />\n</template>\n'), []);
  assert.deepStrictEqual(rulesFor('<template>\n  <TImage src="/cover.png" :alt />\n</template>\n'), []);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image src="/cover.png" v-bind="{ alt: \'Cover\' }" />\n</template>\n'), []);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image src="/cover.png" title="Example alt=Cover" />\n</template>\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<template>\n  <t-image-viewer :images="imgs" />\n  <TImageViewer :images="imgs" />\n</template>\n'), []);
});

test("img-no-alt treats a Vue v-bind of a variable or $attrs as a spread that may carry alt (issue #830)", () => {
  const lines = (src, file = "Cover.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #830 repro: the same spread as JSX <img {...imageAttrs} />.
  const repro = [
    "<template>",
    '  <img src="/cover.png" v-bind="imageAttrs" />',
    '  <img src="/cover.png" v-bind="$attrs" />',
    '  <NuxtImg src="/cover.png" v-bind="image" />',
    '  <img src="/cover.png" v-bind="{ alt: title }" />',
    "</template>",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), []);
  assert.deepStrictEqual(lines('export const Cover = ({ imageAttrs }) => <img src="/cover.png" {...imageAttrs} />;\n', "Cover.tsx"), []);
  assert.deepStrictEqual(lines("<template>\n  <img src=\"/cover.png\" v-bind='props.image' />\n</template>\n"), []);
  // Still reported: a bound src only, an object literal with no alt, an empty v-bind.
  assert.deepStrictEqual(lines('<template>\n  <img v-bind:src="url" />\n</template>\n'), [2]);
  assert.deepStrictEqual(lines('<template>\n  <img src="/a.png" v-bind="{ src: url }" />\n</template>\n'), [2]);
  assert.deepStrictEqual(lines('<template>\n  <img src="/a.png" v-bind="" />\n</template>\n'), [2]);
});

test("img-no-alt flags shadcn/Radix AvatarImage and Avatar.Image without alt, and ignores AvatarFallback", () => {
  const rulesFor = (src) => scanSource(src, "UserMenu.tsx").map((f) => f.rule);
  // Flagged: the exact lines from the issue.
  assert.deepStrictEqual(rulesFor('<Avatar><AvatarImage src={user.avatar} /><AvatarFallback>KY</AvatarFallback></Avatar>\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor("<AvatarPrimitive.Image src={user.avatar} />\n"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor("<Avatar.Image src={user.avatar} />\n"), ["img-no-alt"]);
  // Unflagged: alt present, or alt="" for decoration.
  assert.deepStrictEqual(rulesFor("<AvatarImage src={user.avatar} alt={user.name} />\n"), []);
  assert.deepStrictEqual(rulesFor('<AvatarImage src={user.avatar} alt="" />\n'), []);
  assert.deepStrictEqual(rulesFor("<AvatarPrimitive.Image src={user.avatar} alt={user.name} />\n"), []);
  assert.deepStrictEqual(rulesFor('<Avatar.Image src={user.avatar} alt="" />\n'), []);
  // An `alt` reference inside another attribute's expression is not an alt attribute.
  assert.deepStrictEqual(rulesFor("<AvatarImage src={user.avatar} title={alt} />\n"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="/hero.png" title={alt} />\n'), ["img-no-alt"]);
  // A top-level spread or Svelte shorthand still supplies alt.
  assert.deepStrictEqual(rulesFor("<AvatarImage src={user.avatar} {...props} />\n"), []);
  // Text fallback is not an image.
  assert.deepStrictEqual(rulesFor("<AvatarFallback>KY</AvatarFallback>\n"), []);
});

test("img-no-alt ignores react-native-paper Avatar.Image with source instead of src (issue #479)", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Avatar.Image size={24} source={require("../a.png")} />\n'), []);
  assert.deepStrictEqual(rulesFor('<Avatar.Image size={24} source={require("../a.png")} accessibilityLabel="Profile" />\n'), []);
  // The Radix Avatar.Image still fires without alt.
  assert.deepStrictEqual(rulesFor('<Avatar.Image src="/a.png" />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor("<Avatar.Image src={user.avatar} />\n"), ["img-no-alt"]);
});

test("img-no-alt ignores role=presentation and role=none", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<img src="b.png" role="presentation" />\n'), []);
  assert.deepStrictEqual(rulesFor("<img src=\"c.png\" role='none' />\n"), []);
  assert.deepStrictEqual(rulesFor('<img src="d.png" role={"presentation"} />\n'), []);
  assert.deepStrictEqual(rulesFor("<img src=\"e.png\" role={'none'} />\n"), []);
  assert.deepStrictEqual(rulesFor('<img src="f.png" role="PRESENTATION" />\n'), []);
  // Unquoted HTML and JSX template-literal roles are decorative too (#399).
  assert.deepStrictEqual(rulesFor('<img src="b.png" role=presentation />\n'), []);
  assert.deepStrictEqual(rulesFor("<img src=c.png role=none>\n"), []);
  assert.deepStrictEqual(rulesFor("<img src=\"d.png\" role={`presentation`} />\n"), []);
  assert.deepStrictEqual(rulesFor("<img src=\"e.png\" role={`none`} />\n"), []);
  assert.deepStrictEqual(rulesFor('<img src="decor.png" alt="" />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="g.png" data-role="presentation" />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="h.png" role="button" />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="i.png" />\n'), ["img-no-alt"]);
  // Only a static role string counts. Dynamic bindings and a role word inside
  // another attribute's value still need alt text.
  assert.deepStrictEqual(rulesFor('<img src="j.png" role={isDecorative ? "none" : "img"} />\n'), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor("<img src=\"k.png\" title='role=\"presentation\"' />\n"), ["img-no-alt"]);
});

test("img-no-alt accepts ARIA names and hidden images (issue #585)", () => {
  const rulesFor = (attributes, file) =>
    scanSource(`<img src="photo.png" ${attributes} />\n`, file).map((f) => f.rule);

  for (const [file, attributes] of [
    ["index.html", 'aria-label="Team photo"'],
    ["index.html", 'aria-label="&amp;#32;"'],
    ["index.html", 'aria-label="&#32;Team photo"'],
    ["index.html", 'aria-labelledby="team-heading"'],
    ["a.tsx", 'aria-label={"Team photo"}'],
    ["a.tsx", 'aria-label={"&#32;"}'],
    ["a.tsx", "aria-labelledby={headingId}"],
    ["a.vue", ':aria-label="photoLabel"'],
    ["a.vue", 'v-bind:aria-labelledby="headingId"'],
    ["a.component.html", '[attr.aria-label]="photoLabel"'],
    ["a.component.html", '[attr.aria-labelledby]="headingId"'],
    ["index.html", 'aria-hidden="true"'],
    ["index.html", "aria-hidden=true"],
    ["a.tsx", "aria-hidden={true}"],
    ["a.tsx", "aria-hidden"],
    ["a.vue", ':aria-hidden="true"'],
    ["a.component.html", '[attr.aria-hidden]="true"'],
  ]) {
    assert.deepStrictEqual(rulesFor(attributes, file), [], `${file}: ${attributes}`);
  }

  for (const [file, attributes] of [
    ["index.html", 'aria-label=""'],
    ["index.html", 'aria-label="   "'],
    ["index.html", 'aria-label="&#32;"'],
    ["index.html", 'aria-label="&#x20;"'],
    ["index.html", 'aria-label="&#32"'],
    ["index.html", 'aria-label="&nbsp;&Tab;"'],
    ["index.html", 'aria-labelledby=""'],
    ["index.html", "aria-label"],
    ["a.tsx", 'aria-label={""}'],
    ["a.tsx", "aria-label={null}"],
    ["a.vue", ":aria-label=\"''\""],
    ["a.component.html", "[attr.aria-labelledby]=\"''\""],
    ["index.html", 'aria-hidden="false"'],
    ["a.tsx", "aria-hidden={false}"],
    ["a.tsx", "aria-hidden={isHidden}"],
    ["a.vue", ':aria-hidden="isHidden"'],
    ["index.html", 'data-aria-label="Acme"'],
    ["index.html", 'data-aria-hidden="true"'],
    ["index.html", 'title="aria-label"'],
    ["index.html", "title='Example aria-label=\"Acme\"'"],
    ["index.html", "title = aria-hidden"],
    ["a.tsx", 'title={format("example aria-hidden=true")}'],
  ]) {
    assert.deepStrictEqual(rulesFor(attributes, file), ["img-no-alt"], `${file}: ${attributes}`);
  }
});

test("img-no-alt reads HTML references in aria-hidden once (issue #585)", () => {
  const rulesFor = (value) =>
    scanSource(`<img src="photo.png" aria-hidden="${value}">`, "index.html").map((f) => f.rule);

  assert.deepStrictEqual(rulesFor("&#116;rue"), []);
  assert.deepStrictEqual(rulesFor("tr&#x75;e"), []);
  assert.deepStrictEqual(rulesFor("&#102;alse"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor("&amp;#116;rue"), ["img-no-alt"]);
});

test("img-no-alt checks the value of escaped ARIA strings (issue #585)", () => {
  const rulesFor = (attributes) =>
    scanSource(`<img src="photo.png" ${attributes} />`, "a.tsx").map((f) => f.rule);

  for (const attributes of [
    'aria-label={"\\t"}',
    "aria-label={'\\n\\x20\\u00a0'}",
    'aria-labelledby={`\\u{2003}`}',
    'aria-label={"\\\n"}',
  ]) {
    assert.deepStrictEqual(rulesFor(attributes), ["img-no-alt"], attributes);
  }
  assert.deepStrictEqual(rulesFor('aria-label={"\\\\t"}'), []);
  assert.deepStrictEqual(rulesFor('aria-label={"&#32;"}'), []);
  assert.deepStrictEqual(rulesFor('aria-label={"\\tTeam photo"}'), []);
  assert.deepStrictEqual(rulesFor('aria-hidden={"tr\\u0075e"}'), []);
});

test("img-no-alt decodes markup before reading Vue and Angular ARIA bindings (issue #585)", () => {
  const rulesFor = (attributes, file) =>
    scanSource(`<img src="photo.png" ${attributes} />`, file).map((f) => f.rule);

  for (const [file, binding] of [
    ["a.vue", (attr) => ":" + attr],
    ["a.component.html", (attr) => `[attr.${attr}]`],
  ]) {
    for (const [attr, value, expected] of [
      ["aria-label", "'&#32;'", ["img-no-alt"]],
      ["aria-label", "&apos;&nbsp;&apos;", ["img-no-alt"]],
      ["aria-label", "&quot;&bsol;t&quot;", ["img-no-alt"]],
      ["aria-labelledby", "&#39;&#x20;&#39;", ["img-no-alt"]],
      ["aria-label", "'&amp;#32;'", []],
      ["aria-label", "&quot;Team photo&quot;", []],
      ["aria-hidden", "&#116;rue", []],
      ["aria-hidden", "&quot;tr&#117;e&quot;", []],
      ["aria-hidden", "&#102;alse", ["img-no-alt"]],
      ["aria-hidden", "&quot;&amp;#116;rue&quot;", ["img-no-alt"]],
    ]) {
      const attributes = `${binding(attr)}="${value}"`;
      assert.deepStrictEqual(rulesFor(attributes, file), expected, `${file}: ${attributes}`);
    }
  }
  assert.deepStrictEqual(rulesFor(':aria-label="&quot;&bsol;x20&quot;"', "a.vue"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('[attr.aria-label]="&quot;&bsol;x20&quot;"', "a.component.html"), []);
  assert.deepStrictEqual(rulesFor(':aria-hidden="&quot;tr&bsol;x75e&quot;"', "a.vue"), []);
  assert.deepStrictEqual(rulesFor('[attr.aria-hidden]="&quot;tr&bsol;x75e&quot;"', "a.component.html"), ["img-no-alt"]);
});

test("clickable-div reads a clickable MUI Avatar", () => {
  const rulesFor = (src) => scanSource(src, "Team.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<Avatar onClick={open}>AD</Avatar>\n"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor("<Avatar>AD</Avatar>\n"), []);
  assert.deepStrictEqual(rulesFor('<Chip onClick={open} label="Tag" />\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<Chip label="Tag" />\n'), []);
  // ListItemButton, MenuItem and Tab are real controls, not a div with a handler.
  assert.deepStrictEqual(rulesFor("<ListItemButton onClick={go}>x</ListItemButton>\n"), []);
});

test("clickable-div reads a dotted sub-component with a handler", () => {
  const rulesFor = (src) => scanSource(src, "List.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<List.Item onClick={() => open(id)}>Open</List.Item>\n"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor("<Card.Body onClick={() => open(id)}>Open</Card.Body>\n"), ["clickable-div"]);
  // No handler, no finding.
  assert.deepStrictEqual(rulesFor("<List.Item>x</List.Item>\n"), []);
});

test("clickable-div flags a href-less anchor with onClick", () => {
  const findingsFor = (src) => scanSource(src, "a.tsx");
  const src = [
    "<a onClick={go}>Go</a>",
    "<span onClick={go}>Go</span>",
    '<a href="/docs" onClick={track}>Docs</a>',
    "",
  ].join("\n");
  const flagged = findingsFor(src).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  assert.deepStrictEqual(flagged, [1, 2]);
  assert.deepStrictEqual(scanSource('<a :href="url" @click="track">Docs</a>\n', "a.vue"), []);
  // A button role with a tabIndex is the one escape hatch for anchors...
  assert.deepStrictEqual(findingsFor('<a onClick={go} role="button" tabIndex={0}>Go</a>\n'), []);
  // ...but role alone or tabIndex alone does not excuse it.
  assert.deepStrictEqual(findingsFor('<a onClick={go} role="button">Go</a>\n').map((f) => f.rule), ["clickable-div"]);
  assert.deepStrictEqual(findingsFor('<a onClick={go} tabIndex={0}>Go</a>\n').map((f) => f.rule), ["clickable-div"]);
});

test("clickable-div leaves an empty aria-hidden modal backdrop alone (issue #1363)", () => {
  const lines = (src, file = "a.tsx") => scanSource(src, file).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  const src = [
    '<div className="fixed inset-0" aria-hidden="true" onClick={onClose} />',
    "<div aria-hidden={true} onClick={onClose}></div>",
    "<div aria-hidden onClick={onClose} />",
    '<div aria-hidden="true" onClick={open}>Open order</div>',
    "<div onClick={open} />",
    '<div aria-hidden="false" onClick={onClose} />',
    "<div aria-hidden={hide} onClick={onClose} />",
    '<div title=\'aria-hidden="true"\' onClick={onClose} />',
    '<div aria-hidden="true" onClick={onClose}><span /></div>',
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(src), [4, 5, 6, 7, 8, 9]);
  assert.deepStrictEqual(lines('<template>\n  <div class="backdrop" aria-hidden="true" @click="close"></div>\n</template>\n', "Drawer.vue"), []);
});

test("clickable-div treats an Angular anchor with routerLink like one with href (issue #464)", () => {
  const lines = (src) => scanSource(src, "nav.component.html").filter((f) => f.rule === "clickable-div").map((f) => f.line);
  // RouterLink sets href on the <a> at render time, so it is a real link.
  assert.deepStrictEqual(lines('<a routerLink="/settings" (click)="track()">Settings</a>\n'), []);
  assert.deepStrictEqual(lines(`<a [routerLink]="['/users', id]" (click)="track()">User</a>\n`), []);
  assert.deepStrictEqual(lines(`<a [attr.href]="'/plans'" (click)="track()">Plans</a>\n`), []);
  // Only routerLink itself counts: routerLinkActive and data-routerLink do not set href.
  assert.deepStrictEqual(lines('<a routerLinkActive="active" (click)="go()">Go</a>\n'), [1]);
  assert.deepStrictEqual(lines('<a data-routerLink="/x" (click)="go()">Go</a>\n'), [1]);
  // A div gets no href from routerLink, so it still fires.
  assert.deepStrictEqual(lines('<div routerLink="/x" (click)="go()">Go</div>\n'), [1]);
});

test("clickable-div requires both an interactive role and tabIndex on div/span/li/td/tr/img", () => {
  const rulesFor = (src, file = "a.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<div role="button" onClick={open}>Open</div>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<div tabIndex={0} onClick={open}>Open</div>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<div role="presentation" tabIndex={0} onClick={open}>Open</div>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<div role="none" tabIndex={0} onClick={open}>Open</div>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<li role="listitem" tabIndex={0} onClick={open}>Open</li>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<img role="img" tabIndex={0} onClick={open} alt="Open" />\n'), ["clickable-div"]);
  // Interactive role + tabIndex stays quiet across JSX, Vue, and Svelte.
  assert.deepStrictEqual(rulesFor('<div role="button" tabIndex={0} onClick={open}>Open</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<div role="button" :tabindex="0" @click="open">Open</div>\n', "A.vue"), []);
  assert.deepStrictEqual(rulesFor('<div role="button" tabindex="0" on:click={open}>Open</div>\n', "A.svelte"), []);
});

test("clickable-div counts composite widget roles like listbox and menu as interactive (issue #974)", () => {
  const lines = (src) =>
    scanSource(src, "Menu.tsx", { kind: "web" }).filter((f) => f.rule === "clickable-div").map((f) => f.line);

  // A focusable composite widget with a key handler stays quiet, like role="button".
  for (const role of ["listbox", "menu", "menubar", "tablist", "radiogroup", "tree", "treegrid", "grid", "gridcell"]) {
    const src = `<div role="${role}" tabIndex={0} onClick={() => pick()} onKeyDown={() => pick()}>A</div>\n`;
    assert.deepStrictEqual(lines(src), [], role);
  }
  // A brace inside a quoted value does not open an expression, so the role and tabIndex
  // between two such values are still this element's own.
  assert.deepStrictEqual(lines('<div title="{" role="button" tabIndex={0} onClick={open} data-close="<}" />\n'), []);
  // A role written as an expression keeps its value, even with a generic type in it.
  assert.deepStrictEqual(
    lines('<div role={"button" as React.ComponentProps<"div">["role"]} tabIndex={0} onClick={open} />\n'),
    [],
  );
  // Still reported: the same roles without tabIndex, roles that are not widgets, and data-role.
  for (const src of [
    '<div role="listbox" onClick={() => pick()}>A</div>\n',
    '<div role="menu" onClick={() => pick()}>A</div>\n',
    '<div role="list" tabIndex={0} onClick={() => pick()}>A</div>\n',
    '<div role="group" tabIndex={0} onClick={() => pick()}>A</div>\n',
    '<div role="presentation" tabIndex={0} onClick={() => pick()}>A</div>\n',
    '<div data-role="menu" tabIndex={0} onClick={() => pick()}>A</div>\n',
    // A role name that only starts with a widget role is not that role.
    '<div role="menu-trigger" tabIndex={0} onClick={() => pick()}>A</div>\n',
    // The role or tabIndex of an element passed in an attribute is not this element's.
    '<div role="presentation" tabIndex={0} onClick={open} children={<div role="menu" />} />\n',
    '<div role="menu" onClick={open} icon={<span tabIndex={0} />}>A</div>\n',
    // Text in another attribute's value is not an attribute.
    '<div role="menu" title="tabIndex=0" onClick={open} />\n',
    '<div title="role=button" tabIndex={0} onClick={open} />\n',
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }
});

test("clickable-div accepts an interactive role set only when the element is clickable", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  assert.deepStrictEqual(lines('<div role={clickable ? "button" : undefined} tabIndex={clickable ? 0 : undefined} onClick={onClick} onKeyDown={onKey}>Open</div>\n', "Card.tsx"), []);
  assert.deepStrictEqual(lines(`<template>\n  <div :role="clickable ? 'link' : undefined" :tabindex="clickable ? 0 : undefined" @click="open">Open</div>\n</template>\n`, "Card.vue"), []);
  assert.deepStrictEqual(lines("<header role={onToggle ? 'button' : undefined} tabindex={onToggle ? 0 : undefined} on:click={toggle}>Open</header>\n", "Column.svelte"), []);
  assert.deepStrictEqual(lines('<div role={kind === "action" ? "button" : undefined} tabIndex={0} onClick={onClick}>Open</div>\n', "Card.tsx"), []);
  assert.deepStrictEqual(lines('<div role={disabled ? undefined : "button"} tabIndex={0} onClick={onClick}>Open</div>\n', "Card.tsx"), []);
  assert.deepStrictEqual(lines('<div role={enabled ? "button" === kind ? "group" : "presentation" : undefined} tabIndex={0} onClick={open}>Open</div>\n', "Card.tsx"), [1]);
  // no tabIndex, a role that is not interactive, or a role passed to a child still reports
  assert.deepStrictEqual(lines('<div role={clickable ? "button" : undefined} onClick={onClick}>Open</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(lines('<div role={open ? "dialog" : undefined} tabIndex={0} onClick={onClick}>Open</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(lines('<div tabIndex={0} onClick={onClick}><Content role={editable ? "textbox" : undefined} /></div>\n', "Card.tsx"), [1]);
});

test("clickable-div flags click handlers on table rows (issue #247)", () => {
  const lines = (src, file = "Orders.tsx") => scanSource(src, file).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  const repro = [
    "export function Orders({ orders, open }) {",
    "  return (",
    "    <table>",
    "      <tbody>",
    "        {orders.map((o) => (",
    "          <tr key={o.id} onClick={() => open(o.id)}>",
    "            <td>{o.number}</td>",
    "          </tr>",
    "        ))}",
    "      </tbody>",
    "    </table>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [6]);
  assert.deepStrictEqual(lines('<tr @click="open">\n  <td>Open</td>\n</tr>\n', "Orders.vue"), [1]);
  assert.deepStrictEqual(lines('<tr (click)="open()">\n  <td>Open</td>\n</tr>\n', "orders.component.html"), [1]);
  assert.deepStrictEqual(lines("<tr on:click={open}>\n  <td>Open</td>\n</tr>\n", "Orders.svelte"), [1]);
  assert.deepStrictEqual(lines('<tr role="button" onClick={open}>\n  <td>Open</td>\n</tr>\n'), [1]);
  // Quiet: no handler, a component row, an interactive role with tabIndex, and <track>.
  assert.deepStrictEqual(lines("<tr>\n  <td>Open</td>\n</tr>\n"), []);
  assert.deepStrictEqual(lines("<TableRow onClick={open}>\n  <TableCell>Open</TableCell>\n</TableRow>\n"), []);
  assert.deepStrictEqual(lines('<tr role="button" tabIndex={0} onClick={open}>\n  <td>Open</td>\n</tr>\n'), []);
  assert.deepStrictEqual(lines('<track kind="captions" onClick={open} />\n'), []);
});

test("clickable-div flags click handlers on table header cells (issue #299)", () => {
  const lines = (src, file = "Table.tsx") => scanSource(src, file).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  // The repro from issue #299.
  const repro = [
    'export const Table = ({ sort }) => (',
    "  <table>",
    "    <thead>",
    "      <tr>",
    '        <th onClick={() => sort("name")}>Name</th>',
    "      </tr>",
    "    </thead>",
    "  </table>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [5]);
  assert.deepStrictEqual(lines('<th @click="sort">Name</th>\n', "Table.vue"), [1]);
  assert.deepStrictEqual(lines('<th (click)="sort()">Name</th>\n', "table.component.html"), [1]);
  assert.deepStrictEqual(lines("<th on:click={sort}>Name</th>\n", "Table.svelte"), [1]);
  // Quiet: a button inside the header cell, an interactive role with tabIndex,
  // and a longer custom tag that only starts the same way.
  assert.deepStrictEqual(lines('<th><button onClick={sort}>Name</button></th>\n'), []);
  assert.deepStrictEqual(lines('<th role="button" tabIndex={0} onClick={sort}>Name</th>\n'), []);
  assert.deepStrictEqual(lines('<th-sort (click)="sort()">Name</th-sort>\n', "table.component.html"), []);
});

test("tagEnd skips strings inside an attribute expression", () => {
  const imgs = (code) => scanSource(code, "A.tsx").filter((f) => f.rule === "img-no-alt");
  assert.deepStrictEqual(imgs('<img onLoad={() => loaded("}")} alt="Photo" src={src} />\n').length, 0);
  // nor does a quote inside a regex literal in an expression
  assert.deepStrictEqual(imgs('<img onLoad={() => /"/.test(value)} alt="Photo" src={src} />\n').length, 0);
});

test("clickable-div catches lowercase onclick in Svelte 5 and plain HTML (issue #141)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  const svelte = '<script>\n  let open = $state(false);\n</script>\n\n<div class="card" onclick={() => (open = true)}>Details</div>\n';
  assert.deepStrictEqual(lines(svelte, "Card.svelte"), [5]);
  assert.deepStrictEqual(lines('<div class="card" onclick="openCard()">Details</div>\n', "page.html"), [1]);
  assert.deepStrictEqual(lines('<span onclick="toggle()">More</span>\n', "page.html"), [1]);
  // The exemptions still apply: an anchor with href, or an interactive role and tabindex.
  assert.deepStrictEqual(lines('<a href="/details" onclick="track()">Details</a>\n', "page.html"), []);
  assert.deepStrictEqual(lines('<a href={url} onclick={track}>Details</a>\n', "Card.svelte"), []);
  assert.deepStrictEqual(lines('<div role="button" tabindex="0" onclick={open}>Open</div>\n', "Card.svelte"), []);
  // Event modifiers: Vue @click.stop, Svelte 4 on:click|preventDefault.
  assert.deepStrictEqual(lines('<div @click.stop="open">x</div>\n', "A.vue"), [1]);
  assert.deepStrictEqual(lines('<div v-on:click.prevent.self="open">x</div>\n', "A.vue"), [1]);
  assert.deepStrictEqual(lines("<div on:click|preventDefault={open}>x</div>\n", "A.svelte"), [1]);
  assert.deepStrictEqual(lines('<div role="button" tabindex="0" @click.stop="open">x</div>\n', "A.vue"), []);
  // An arrow function or a quoted > in an earlier attribute does not hide the handler.
  assert.deepStrictEqual(lines("<div onKeyDown={(e) => handleKey(e)} onClick={open}>Open</div>\n", "A.tsx"), [1]);
  assert.deepStrictEqual(lines("<div on:keydown={(e) => handleKey(e)} onclick={open}>Open</div>\n", "A.svelte"), [1]);
  assert.deepStrictEqual(lines('<div title="a > b" onclick="go()">x</div>\n', "page.html"), [1]);
  assert.deepStrictEqual(lines('<a title="a > b" href="/x" onclick="go()">x</a>\n', "page.html"), []);
  // A handler of a nested element inside an attribute belongs to that element.
  assert.deepStrictEqual(lines('<div render={<span role="button" tabIndex={0} onClick={x}>Open</span>} />\n', "A.tsx"), []);
  assert.deepStrictEqual(lines('<div render={\n  <span onClick={x}>Open</span>\n} />\n', "A.tsx"), [2]);
  // A brace inside a quoted value is text, not an expression.
  assert.deepStrictEqual(lines('<div title="{" onClick={x}>Open</div>\n', "A.tsx"), [1]);
  // A real button with onclick is fine.
  assert.deepStrictEqual(lines('<button onclick="openCard()">Details</button>\n', "page.html"), []);
});

test("focus-removed flags a bare focus:outline-none, not one with a ring replacement", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<input className="focus:outline-none" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="focus:!outline-none" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="focus-visible:!outline-none" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="outline-none" />\n'), ["focus-removed"]);
  // A replacement focus style in the same string (or nearby) keeps it quiet.
  assert.deepStrictEqual(rulesFor('<input className="focus:outline-none focus:ring-2" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="focus:!outline-none focus:ring-2" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="focus:outline-none focus-visible:ring-2" />\n'), []);
  // Chakra / Mantine outline JSX props remove focus the same way.
  assert.deepStrictEqual(rulesFor('<Button outline="none">Save</Button>\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<Input outline={0} />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<Button data-outline="none">Save</Button>\n'), []);
  assert.deepStrictEqual(scanSource("@mixin custom-focus { --my-outline: 2px solid blue; }\n.btn:focus { outline: none; @include custom-focus; }\n", "a.scss").map((f) => f.rule), ["focus-removed"]);
  assert.deepStrictEqual(scanSource(".btn:focus { outline: none; --focus-box-shadow: 0 0 0 2px blue; }\n", "a.css").map((f) => f.rule), ["focus-removed"]);
  assert.deepStrictEqual(scanSource(".btn:focus { outline: none; --focus-border-color: blue; }\n", "a.css").map((f) => f.rule), ["focus-removed"]);
});

test("focus-removed treats Tailwind v4 outline-hidden like outline-none", () => {
  const rulesFor = (src, file = "a.tsx") => scanSource(src, file).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<input className="rounded border px-3 focus:outline-hidden" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="outline-hidden" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input class="rounded border px-3 focus:outline-hidden" />\n', "Input.html"), ["focus-removed"]);
  // A replacement focus style keeps it quiet; focus:outline-hidden itself is not one.
  assert.deepStrictEqual(rulesFor('<input className="focus:outline-hidden focus-visible:ring-2" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="focus:outline-hidden focus:ring-2" />\n'), []);
  // A variant on the removal itself is not a replacement focus style.
  assert.deepStrictEqual(rulesFor('<input className="focus-visible:outline-hidden" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="focus-visible:outline-none" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="focus-visible:outline-hidden focus-visible:ring-2" />\n'), []);
});

test("focus-removed treats Tailwind's outline-0 like outline-none (issue #283)", () => {
  const rulesFor = (src, file = "Search.tsx") => scanSource(src, file).map((f) => f.rule);
  // Issue #283 repro:
  assert.deepStrictEqual(rulesFor('export const Search = () => <input className="rounded-md border focus:outline-0" aria-label="Search" />;\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="outline-0" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input class="rounded border px-3 focus:outline-0" />\n', "Input.html"), ["focus-removed"]);
  // A replacement focus style keeps it quiet; the outline-0 token itself is not one.
  assert.deepStrictEqual(rulesFor('<input className="focus:outline-0 focus-visible:ring-2" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="outline-0 focus:ring-2" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="focus-visible:outline-0" />\n'), ["focus-removed"]);
  assert.deepStrictEqual(rulesFor('<input className="focus-visible:outline-0 focus-visible:ring-2" />\n'), []);
  // Other outline widths and the offset utilities do not remove the ring.
  assert.deepStrictEqual(rulesFor('<input className="outline-2" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="outline-offset-0" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="outline outline-offset-2" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input className="focus:outline-2 focus:outline-offset-0" />\n'), []);
});

test("focus-removed reads a Tailwind @apply line like a class string (issue #706)", () => {
  const lines = (src, file = "app.css") => scanSource(src, file).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Issue #706 repro:
  assert.deepStrictEqual(lines(".btn {\n  @apply rounded-md px-4 py-2 focus:outline-none;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".btn {\n  @apply rounded-md px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500;\n}\n"), []);
  // A removal is still a removal when the same line also carries ring-0.
  assert.deepStrictEqual(lines(".card {\n  @apply focus:outline-none focus:ring-0;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".card {\n  @apply outline-none;\n}\n", "theme.scss"), [2]);
  assert.deepStrictEqual(lines(".card {\n  @apply focus-visible:outline-hidden;\n}\n", "theme.pcss"), [2]);
  assert.deepStrictEqual(lines(".card {\n  @apply outline-none focus-visible:ring-2 focus-visible:ring-offset-2;\n}\n"), []);
  // Near misses: widths and offsets do not remove the ring, and a line without an outline class is not read.
  assert.deepStrictEqual(lines(".btn {\n  @apply outline outline-2 outline-offset-2;\n}\n"), []);
  assert.deepStrictEqual(lines(".btn {\n  @apply rounded-md px-4;\n}\n"), []);
  // A <style> block in a Vue file is read the same way.
  const vue = '<template><button class="btn">Save</button></template>\n<style>\n.btn {\n  @apply focus:outline-none;\n}\n</style>\n';
  assert.deepStrictEqual(lines(vue, "Button.vue"), [4]);
});

test("focus-removed skips hyphenated class names, paths and fractional widths around outline tokens", () => {
  const lines = (src, file = "a.tsx") => scanSource(src, file).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Hyphenated custom classes, URL paths and fractional widths are not Tailwind outline removals.
  assert.deepStrictEqual(lines('<button className="btn-outline-none">Save</button>\n'), []);
  assert.deepStrictEqual(lines('<div className="border-outline-0">Card</div>\n'), []);
  assert.deepStrictEqual(lines('<button className="card-outline-hidden">View</button>\n'), []);
  assert.deepStrictEqual(lines('<button className="outline-none-custom">Save</button>\n'), []);
  assert.deepStrictEqual(lines('<a href="/docs/outline-none">Outline docs</a>\n'), []);
  assert.deepStrictEqual(lines('<input className="focus:outline-0.5" aria-label="Search" />\n'), []);
  assert.deepStrictEqual(lines('<input className="outline-none focus:outline-0.5" aria-label="Search" />\n'), []);
  assert.deepStrictEqual(lines('<input className="outline-none focus:ring-0.5" aria-label="Search" />\n'), []);
  assert.deepStrictEqual(lines('<input className="outline-none focus:border-0.5" aria-label="Search" />\n'), []);
  assert.deepStrictEqual(lines('.btn { @apply btn-outline-none; }\n', "app.css"), []);
  assert.deepStrictEqual(lines('.btn { @apply focus:outline-0.5; }\n', "app.css"), []);
  assert.deepStrictEqual(lines('.btn { @apply outline-none focus:outline-0.5; }\n', "app.css"), []);
  // Real Tailwind outline removals beside those tokens still report.
  assert.deepStrictEqual(lines('<button className="btn-outline-none focus:outline-none">Save</button>\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none!" aria-label="Search" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-0!" aria-label="Search" />\n'), [1]);
  assert.deepStrictEqual(lines('.btn { @apply btn-outline-none focus:outline-none; }\n', "app.css"), [1]);
});

test("focus-removed treats focus:ring-0 and focus:shadow-none as removals, not replacements (issue #398)", () => {
  const lines = (src, file = "Form.tsx") => scanSource(src, file).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Issue #398 repro:
  const repro = [
    "export const A = () => (",
    "  <>",
    '    <button className="focus:outline-none focus:ring-0">a</button>',
    '    <input className="outline-none focus:ring-0 focus:border-transparent" />',
    '    <button className="focus:outline-none focus:shadow-none">b</button>',
    '    <button className="focus-visible:outline-none focus-visible:ring-0">c</button>',
    '    <button className="focus:outline-none focus:ring-2">ok</button>',
    "  </>",
    ");",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [3, 4, 5, 6]);
  // Each removal class on its own is not a replacement focus style either.
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:ring-transparent" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:border-0" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus-visible:outline-none focus-visible:shadow-none" />\n'), [1]);
  // A real ring on keyboard focus stays quiet even with a removal elsewhere.
  assert.deepStrictEqual(lines('<button className="focus:outline-none focus-visible:ring-2 focus:ring-0" />\n'), []);
  // A replacement in another string of the same cn(...) call still counts,
  // but a replacement on a different element does not.
  assert.deepStrictEqual(lines('<input className={cn("focus:outline-none", "focus:ring-2")} />\n'), []);
  assert.deepStrictEqual(lines('<input className={cn("focus:outline-none", "focus:ring-0")} />\n'), [1]);
  assert.deepStrictEqual(lines('<button className="focus:outline-none" /><button className="focus:ring-2" />\n'), [1]);
  // A cn(...) call starting far before the matched string still counts:
  // the lookup has no distance cap, but a closed call is a separate call.
  const filler = "px-4 ".repeat(90);
  assert.deepStrictEqual(lines(`<input className={cn("${filler}", "focus:outline-none", "focus:ring-2")} />\n`), []);
  assert.deepStrictEqual(lines(`<input className={cn("focus:ring-2", "${filler}", "focus:outline-none")} />\n`), []);
  assert.deepStrictEqual(lines('<input className={cn("focus:outline-none")} /><input className={cn("focus:ring-2")} />\n'), [1]);
  // Unconditional string concatenation on the same element counts, in either
  // order; a removal in the other string does not, a conditional branch does
  // not, and a neighbouring element's classes do not.
  assert.deepStrictEqual(lines('<input className={"outline-none " + "focus:ring-2"} />\n'), []);
  assert.deepStrictEqual(lines('<input className={"focus:ring-2" + " outline-none"} />\n'), []);
  assert.deepStrictEqual(lines('<input className={"outline-none " + "focus:ring-0"} />\n'), [1]);
  assert.deepStrictEqual(lines('<input className={cond ? "outline-none" : "focus:ring-2"} />\n'), []);
  assert.deepStrictEqual(lines('<button className={"focus:outline-none"} /><button className={"focus:ring-2"} />\n'), [1]);
  // Stacked variants before the focus variant are still removals, while a
  // nonzero ring under the same stacked variants is still a replacement.
  assert.deepStrictEqual(lines('<input className="focus:outline-none sm:focus:ring-0" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none sm:focus-visible:ring-0" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none md:hover:focus:shadow-none" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none sm:focus:ring-2" />\n'), []);
  // Focus classes that only set z-index, ring offset, cursor or placeholder
  // color draw nothing, so they are not a replacement focus style (#829).
  const search = [
    'export const A = () => <input aria-label="Search" className="relative rounded-md border focus:z-10 focus:outline-none" />;',
    'export const B = () => <input aria-label="Search" className="rounded-md border focus:outline-none focus:ring-offset-2" />;',
    'export const C = () => <input aria-label="Search" className="rounded-md border focus:outline-none focus:cursor-text" />;',
    'export const D = () => <input aria-label="Search" className="rounded-md border focus:outline-none" />;',
    'export const E = () => <input aria-label="Search" className="rounded-md border focus:outline-none focus:ring-2" />;',
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(search, "Search.tsx"), [1, 2, 3, 4]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:ring-offset-white" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:placeholder-gray-400" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus-visible:z-[5] sm:focus:ring-offset-gray-100" />\n'), [1]);
  // A real focus style next to them still counts.
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:ring-2 focus:z-10" />\n'), []);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:ring-2 focus:ring-offset-2" />\n'), []);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:border-blue-500 focus:cursor-text" />\n'), []);
});

test("focus-removed treats focus:border-none as a removal, like focus:border-0 (issue #1104)", () => {
  const lines = (src, file = "Search.tsx") => scanSource(src, file).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  const inputs = [
    '<input className="border-none outline-none focus:border-none focus:outline-none" />',
    '<input className="focus:outline-none focus:ring-0 focus:border-none" />',
    '<input className="focus:outline-none sm:focus:border-none" />',
    '<input className="focus-visible:outline-none focus-visible:border-none" />',
    '<input className="border-none outline-none focus:border-0 focus:outline-none" />',
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(inputs), [1, 2, 3, 4, 5]);
  // A real replacement next to it still counts.
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:border-none focus:ring-2 focus:ring-blue-500" />\n'), []);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:ring-2 focus:ring-blue-500" />\n'), []);
  assert.deepStrictEqual(lines('<input className="focus:outline-none focus:border-blue-500" />\n'), []);
});

test("focus-removed flags outline: none and outline: 0 in JS/TS files (issue #225)", () => {
  const lines = (src, file = "Field.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Issue #225 repro:
  const repro = [
    'import styled from "styled-components";',
    "",
    "export const Field = styled.input`",
    "  outline: none;",
    "`;",
    "",
    "export function Search() {",
    '  return <input style={{ outline: "none" }} />;',
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [4, 8]);

  // Style objects with 'none' or 0
  assert.deepStrictEqual(lines("<input style={{ outline: 'none' }} />\n"), [1]);
  assert.deepStrictEqual(lines("<input style={{ 'outline': 'none' }} />\n"), [1]);
  assert.deepStrictEqual(lines('<input style={{ "outline": "none" }} />\n'), [1]);
  assert.deepStrictEqual(lines("<input style={{ outline: 0 }} />\n"), [1]);
  assert.deepStrictEqual(lines('<input style={{ "outline": 0 }} />\n'), [1]);
  assert.deepStrictEqual(lines('<input style={{ "outline": "2px solid #2563eb" }} />\n'), []);
  assert.deepStrictEqual(lines("<input style={{ 'outline': '0.125rem solid' }} />\n"), []);

  // Files with focus-visible style stay quiet
  const quietVisible = [
    'import styled from "styled-components";',
    "export const Field = styled.input`",
    "  outline: none;",
    "  &:focus-visible { outline: 2px solid blue; }",
    "`;",
  ].join("\n");
  assert.deepStrictEqual(lines(quietVisible), []);

  // Preserved outlines stay quiet
  assert.deepStrictEqual(lines('<input style={{ outline: "2px solid #2563eb" }} />\n'), []);
});

test("focus-removed flags outline-style: none and outlineStyle: \"none\" (issue #250)", () => {
  const lines = (src, file = "Field.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Issue #250 repro:
  assert.deepStrictEqual(lines('export const Field = () => <input style={{ outlineStyle: "none" }} aria-label="Email" />;\n'), [1]);
  assert.deepStrictEqual(lines("input:focus { outline-style: none; }\n", "field.css"), [1]);
  assert.deepStrictEqual(lines("<input style={{ outlineStyle: 'none' }} />\n"), [1]);
  assert.deepStrictEqual(lines('<input sx={{ "outlineStyle": `none` }} />\n'), [1]);
  // The quiet cases: a real outline value, and a file with a focus-visible style.
  assert.deepStrictEqual(lines("input:focus { outline-style: solid; }\n", "field.css"), []);
  assert.deepStrictEqual(lines('<input style={{ outlineStyle: "auto" }} />\n'), []);
  assert.deepStrictEqual(
    lines('export const Field = () => <input style={{ outlineStyle: "none" }} />;\n:focus-visible { outline: 2px solid blue; }\n'),
    [],
  );
  assert.deepStrictEqual(lines('<input style={{ outlineStyle: "none" }} className="focus-visible:ring-2" />\n'), []);
  assert.deepStrictEqual(lines("input:focus { outline-style: none; } input:focus-visible { outline: 2px solid blue; }\n", "field.css"), []);
});

test("focus-removed flags outline-width: 0 and outlineWidth: 0 (issue #263)", () => {
  const lines = (src, file = "Field.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Issue #263 repro:
  assert.deepStrictEqual(lines('export const Field = () => <input style={{ outlineWidth: 0 }} aria-label="Email" />;\n'), [1]);
  assert.deepStrictEqual(lines("input:focus { outline-width: 0; }\n", "field.css"), [1]);
  assert.deepStrictEqual(lines("input:focus { outline-width: 0px; }\n", "field.css"), [1]);
  assert.deepStrictEqual(lines('<input style={{ outlineWidth: "0" }} />\n'), [1]);
  assert.deepStrictEqual(lines('<input style={{ outlineWidth: "0px" }} />\n'), [1]);
  assert.deepStrictEqual(lines("<input style={{ outlineWidth: '0' }} />\n"), [1]);
  assert.deepStrictEqual(lines('<input sx={{ "outlineWidth": "0rem" }} />\n'), [1]);
  // The quiet cases: a real outline width, and a file with a focus-visible style.
  assert.deepStrictEqual(lines("input:focus { outline-width: 2px; }\n", "field.css"), []);
  assert.deepStrictEqual(lines('<input style={{ outlineWidth: 2 }} />\n'), []);
  assert.deepStrictEqual(lines('<input style={{ outlineWidth: "2px" }} />\n'), []);
  assert.deepStrictEqual(lines("input:focus { outline-width: 0.5px; }\n", "field.css"), []);
  assert.deepStrictEqual(
    lines('export const Field = () => <input style={{ outlineWidth: 0 }} />;\n:focus-visible { outline: 2px solid blue; }\n'),
    [],
  );
  assert.deepStrictEqual(lines('<input style={{ outlineWidth: 0 }} className="focus-visible:ring-2" />\n'), []);
  assert.deepStrictEqual(lines("input:focus { outline-width: 0; } input:focus-visible { outline: 2px solid blue; }\n", "field.css"), []);
});

test("nested-cards flags Bootstrap .card and Tailwind card classes nested in each other (issue #414)", () => {
  const lines = (src, file = "index.html") => scanSource(src, file).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  const repro = [
    '<div class="card">',
    '  <div class="card-body">',
    '    <div class="card"><div class="card-body">inner</div></div>',
    "  </div>",
    "</div>",
    '<div class="rounded-xl border bg-white p-6 shadow-sm">',
    '  <div class="rounded-lg border bg-white p-4 shadow-sm">inner</div>',
    "</div>",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [1, 6]);
  // One card with its parts, and two sibling cards, stay quiet.
  assert.deepStrictEqual(lines('<div class="card">\n  <div class="card-header">Plan</div>\n  <div class="card-body">Pro</div>\n</div>\n'), []);
  assert.deepStrictEqual(lines('<div class="rounded-xl border p-6 shadow-sm">a</div>\n<div class="rounded-xl border p-6 shadow-sm">b</div>\n'), []);
  // A rounded box with a border but no shadow is not a card.
  assert.deepStrictEqual(lines('<div class="rounded-xl border p-6 shadow-sm">\n  <div class="rounded-md border p-2">tag</div>\n</div>\n'), []);
  // Only the element's own class attribute counts, not class text inside another attribute or an expression.
  assert.deepStrictEqual(lines('<div title=\'class="card"\'>\n  <div class="card">x</div>\n</div>\n'), []);
  assert.deepStrictEqual(lines('export const A = () => (\n  <div onClick={() => log(\'class="card"\')}>\n    <div className="card">x</div>\n  </div>\n);\n', "A.tsx"), []);
  // JSX className and shadcn's bg-card count too.
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className="rounded-lg ring-1 bg-card">\n    <section className="rounded-md border shadow">x</section>\n  </div>\n);\n', "A.tsx"), [2]);
});

test("nested-cards reads // and /* in markup text as text, not a comment (issue #1538)", () => {
  const lines = (src, file = "index.html") => scanSource(src, file).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  const siblings = (pre) => `<div class="card">\n<h3>Prompt</h3>\n<div class="codeblock"><pre>${pre}</pre></div>\n</div>\n\n<div class="card">\n<h3>Mitigation</h3>\n<p>Text.</p>\n</div>\n`;
  assert.deepStrictEqual(lines(siblings("code // comment")), []);
  assert.deepStrictEqual(lines(siblings("code // ")), []);
  assert.deepStrictEqual(lines(siblings("a /* b")), []);
  assert.deepStrictEqual(lines('<pre>a /* b</pre>\n<div class="card"><div class="card">x</div></div>\n'), [2]);
  assert.deepStrictEqual(lines(siblings("code // comment"), "Docs.vue"), []);
  // A card really nested after the same line is still reported.
  assert.deepStrictEqual(lines('<div class="card"><pre>code // comment</pre>\n  <div class="card">inner</div>\n</div>\n'), [1]);
  // In a script block, an expression or a Svelte block, // still starts a JS comment.
  assert.deepStrictEqual(lines('<script>\n// <div class="card"><div class="card">x</div></div>\n</script>\n'), []);
  assert.deepStrictEqual(lines('{#if open}\n  {x // <div class="card"><div class="card">x</div></div>\n  }\n{/if}\n', "Card.svelte"), []);
  // A quote in the text before // does not hide the <script> that follows it.
  assert.deepStrictEqual(lines('<p>// "</p><script>\n// <div class="card"><div class="card">x</div></div>\n</script>\n'), []);
  // An EJS/ERB scriptlet, a Blade @php block and <?php ... ?> hold code, so // and /* there are comments.
  const alts = (src, file) => scanSource(src, file).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  for (const [src, file] of [["<%\n// <img src=x>\n%>\n", "page.ejs"], ["<%_ /* <img src=x> */ _%>\n", "page.ejs"], ["<%\n// <img src=x>\n%>\n", "page.html.erb"], ["@php\n// <img src=x>\n@endphp\n", "page.blade.php"], ["<?php\n// <img src=x>\n?>\n", "page.blade.php"]]) assert.deepStrictEqual(alts(src, file), [], file);
  assert.deepStrictEqual(alts("<% if (a) { %>\n<p>a // b</p>\n<% } %>\n<img src=x>\n", "page.ejs"), [4]);
  assert.deepStrictEqual(alts("@php\n$a = 1;\n@endphp\n<p>a // b</p><img src=x>\n", "page.blade.php"), [4]);
  // An inline @php (...) expression, with or without a space before the parenthesis, opens no block.
  for (const open of ["@php($x = 1)", "@php ($x = 1)", "@php\t($x = 1)"]) assert.deepStrictEqual(alts(`${open}\n<p>Press the ` + "`" + ` key</p>\n<!-- <img src=hidden> -->\n<img src=live>\n`, "page.blade.php"), [4], open);
  // Outside a Blade file, @php is page text and opens no code block.
  assert.deepStrictEqual(alts("<p>@php developers press the ` key</p>\n<!-- <img src=hidden> -->\n<img src=live>\n", "index.html"), [3]);
});

test("an unquoted protocol-relative attribute URL does not hide the rest of the line (issue #1561)", () => {
  const page = (href) => `<!doctype html><html><head><link rel=icon href=${href}></head><body><h1 class="bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">Ship faster</h1></body></html>`;
  const found = (src) => scanSource(src, "index.html").map((f) => f.rule).sort();
  assert.deepStrictEqual(found(page("//cdn.example.com/favicon.ico")), found(page('"//cdn.example.com/favicon.ico"')));
  assert.ok(found(page("//cdn.example.com/favicon.ico")).includes("slop-gradient"));
  // Quiet case: the same classes inside a script comment stay hidden.
  assert.deepStrictEqual(found('<script>// bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent\n</script>'), []);
});

test("comments in Liquid CSS and JS assets stay comments (issue #1538)", () => {
  const rules = (src, file) => scanSource(src, file).map((f) => f.rule);
  const gradient = "linear-gradient(90deg, #7c3aed, #db2777)";
  assert.deepStrictEqual(rules(`/* .btn { background: ${gradient}; } */\n`, "theme.scss.liquid"), []);
  assert.deepStrictEqual(rules(`// el.style.background = "${gradient}";\n`, "theme.js.liquid"), []);
  assert.ok(rules(`.btn { background: ${gradient}; }\n`, "theme.css.liquid").includes("slop-gradient"));
  assert.deepStrictEqual(rules(`// .btn\n//   background: ${gradient}\n`, "theme.sass.liquid"), []);
  assert.deepStrictEqual(rules(`/* .btn { background: ${gradient}; } */\n`, "style.css.njk"), []);
  assert.deepStrictEqual(rules(`// el.style.background = "${gradient}";\n`, "app.js.twig"), []);
  for (const file of ["app.mjs.liquid", "app.cjs.liquid", "app.ts.liquid", "app.jsx.njk"]) assert.deepStrictEqual(rules(`// el.style.background = "${gradient}";\n`, file), [], file);
  assert.deepStrictEqual(rules(`/* .btn { background: ${gradient}; } */\n`, "theme.pcss.liquid"), []);
});

test("nested-cards flags PascalCase kit cards like IonCard, VCard, QCard and ElCard (issue #245)", () => {
  const lines = (src, file = "Plans.tsx") => scanSource(src, file).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  const repro = [
    'import { IonCard, IonCardContent } from "@ionic/react";',
    "",
    "export function Plans() {",
    "  return (",
    "    <IonCard>",
    "      <IonCard>",
    "        <IonCardContent>Pro plan</IonCardContent>",
    "      </IonCard>",
    "    </IonCard>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [5]);
  for (const tag of ["VCard", "QCard", "ElCard"]) {
    assert.deepStrictEqual(lines(`<template>\n  <${tag}>\n    <${tag}>Pro plan</${tag}>\n  </${tag}>\n</template>\n`, "Plans.vue"), [2], tag);
  }
  // Card parts inside one card stay quiet.
  assert.deepStrictEqual(lines("<IonCard>\n  <IonCardHeader>Pro</IonCardHeader>\n  <IonCardContent>Plan</IonCardContent>\n</IonCard>\n"), []);
  assert.deepStrictEqual(lines("<template>\n  <VCard>\n    <VCardText>Pro</VCardText>\n  </VCard>\n</template>\n", "Plans.vue"), []);
  assert.deepStrictEqual(lines("<template>\n  <QCard>\n    <QCardSection>Pro</QCardSection>\n  </QCard>\n</template>\n", "Plans.vue"), []);
  assert.deepStrictEqual(lines("<template>\n  <ElCard>\n    <ElCardBody>Pro</ElCardBody>\n  </ElCard>\n</template>\n", "Plans.vue"), []);
});

test("nested-cards reads Nuxt UI's UCard and BootstrapVue's b-card (issue #1081)", () => {
  const lines = (src) => scanSource(src, "Settings.vue", { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  const nest = (outer, inner = outer) => `<template>\n  <${outer}>\n    <${inner}>\n      <p>Plan: Pro</p>\n    </${inner}>\n  </${outer}>\n</template>\n`;
  for (const tag of ["UCard", "u-card", "BCard", "b-card"]) {
    assert.deepStrictEqual(lines(nest(tag)), [2], tag);
  }
  // Mixed with another kit's card, it still nests.
  assert.deepStrictEqual(lines(nest("v-card", "b-card")), [2]);
  assert.deepStrictEqual(lines(nest("UCard", "VCard")), [2]);
  // One card, and the card's parts, stay quiet.
  assert.deepStrictEqual(lines("<template>\n  <UCard>\n    <p>Plan: Pro</p>\n  </UCard>\n</template>\n"), []);
  assert.deepStrictEqual(lines("<template>\n  <b-card>\n    <b-card-header>Pro</b-card-header>\n    <b-card-body>Plan</b-card-body>\n  </b-card>\n</template>\n"), []);
  assert.deepStrictEqual(lines("<template>\n  <BCard>\n    <BCardBody>Plan</BCardBody>\n  </BCard>\n</template>\n"), []);
});

test("nested-cards ignores dotted subcomponents and ion-card parts, still flags a real nested card", () => {
  const rulesFor = (src, file = "a.tsx") => scanSource(src, file).map((f) => f.rule);
  // Issue #65: dotted subcomponents of a single card are not nested cards.
  assert.deepStrictEqual(rulesFor("<Card>\n  <Card.Title title=\"Hi\" />\n  <Card.Content><Text>x</Text></Card.Content>\n</Card>\n"), []);
  // Same for Ionic: hyphenated subcomponents are parts of one card.
  assert.deepStrictEqual(rulesFor("<ion-card><ion-card-header><ion-card-title>x</ion-card-title></ion-card-header></ion-card>", "a.html"), []);
  // A compound tag name starting with Card is not a nested card either.
  assert.deepStrictEqual(rulesFor("<Card><CardHeader>x</CardHeader></Card>"), []);
  // A genuine nested card is still flagged.
  assert.deepStrictEqual(rulesFor("<Card><Card><Text>x</Text></Card></Card>"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor("<Card className=\"x\"><Card className=\"y\">z</Card></Card>"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor("<ion-card><ion-card></ion-card></ion-card>", "a.html"), ["nested-cards"]);
});

test("nested-cards flags Vuetify v-card and Angular Material mat-card nesting, not their card parts", () => {
  const cardLines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => [f.line, f.severity]);
  // Issue #202: the repro, and the same for mat-card.
  const vue = '<template>\n  <v-card>\n    <v-card title="Pro plan"></v-card>\n  </v-card>\n</template>\n';
  assert.deepStrictEqual(cardLines(vue, "Plans.vue"), [[2, "noticeable"]]);
  assert.deepStrictEqual(cardLines("<mat-card><mat-card>Pro plan</mat-card></mat-card>\n", "plans.component.html"), [[1, "noticeable"]]);
  // Card parts inside one card stay quiet, like ion-card-header.
  const vueParts = '<template>\n  <v-card>\n    <v-card-title>Pro</v-card-title>\n    <v-card-text>$9</v-card-text>\n  </v-card>\n</template>\n';
  assert.deepStrictEqual(cardLines(vueParts, "Plans.vue"), []);
  const matParts = "<mat-card>\n  <mat-card-header>Pro</mat-card-header>\n  <mat-card-content>$9</mat-card-content>\n</mat-card>\n";
  assert.deepStrictEqual(cardLines(matParts, "plans.component.html"), []);
});

test("nested-cards flags Quasar q-card and Element Plus el-card nesting, not their card parts (issue #228)", () => {
  const cardLines = (src, file = "Plans.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => [f.line, f.severity]);
  // Issue #228 repro:
  const quasar = '<template>\n  <q-card>\n    <q-card>Pro plan</q-card>\n  </q-card>\n</template>\n';
  assert.deepStrictEqual(cardLines(quasar), [[2, "noticeable"]]);

  const elementPlus = '<template>\n  <el-card>\n    <el-card>Pro plan</el-card>\n  </el-card>\n</template>\n';
  assert.deepStrictEqual(cardLines(elementPlus), [[2, "noticeable"]]);

  // Card parts inside one card stay quiet
  const quasarParts = '<template>\n  <q-card>\n    <q-card-section>Pro</q-card-section>\n    <q-card-actions><q-btn label="Go" /></q-card-actions>\n  </q-card>\n</template>\n';
  assert.deepStrictEqual(cardLines(quasarParts), []);
});

test("nested-cards flags Chakra UI v3 Card.Root nesting, not its card parts (issue #305)", () => {
  const rulesFor = (src, file = "Plans.tsx") => scanSource(src, file).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  // Issue #305 repro:
  const nested = 'import { Card } from "@chakra-ui/react";\n\nexport const Plans = () => (\n  <Card.Root>\n    <Card.Body>\n      <Card.Root>\n        <Card.Body>Pro plan</Card.Body>\n      </Card.Root>\n    </Card.Body>\n  </Card.Root>\n);\n';
  assert.deepStrictEqual(rulesFor(nested), [4]);
  // A single Card.Root with its parts inside stays quiet.
  assert.deepStrictEqual(rulesFor("<Card.Root>\n  <Card.Header>Pro</Card.Header>\n  <Card.Body>$9</Card.Body>\n  <Card.Footer>Buy</Card.Footer>\n</Card.Root>\n"), []);
  // Sibling Card.Root cards stay quiet.
  assert.deepStrictEqual(rulesFor("<Card.Root><Card.Body>A</Card.Body></Card.Root>\n<Card.Root><Card.Body>B</Card.Body></Card.Root>\n"), []);
  assert.deepStrictEqual(rulesFor("<Card><Card>Pro plan</Card></Card>\n"), [1]);
});

test("nested-cards flags Naive UI n-card and Ant Design Vue a-card nesting, not their card parts (issue #266)", () => {
  const cardLines = (src, file = "Plans.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => [f.line, f.severity]);
  // Issue #266 repro:
  const repro = [
    "<template>",
    "  <n-card>",
    "    <n-card>Pro plan</n-card>",
    "  </n-card>",
    "  <a-card>",
    "    <a-card>Team plan</a-card>",
    "  </a-card>",
    "</template>",
  ].join("\n");
  assert.deepStrictEqual(cardLines(repro), [[2, "noticeable"], [5, "noticeable"]]);

  // PascalCase variants
  assert.deepStrictEqual(cardLines("<template>\n  <NCard>\n    <NCard>Pro plan</NCard>\n  </NCard>\n</template>\n"), [[2, "noticeable"]]);
  assert.deepStrictEqual(cardLines("<template>\n  <ACard>\n    <ACard>Team plan</ACard>\n  </ACard>\n</template>\n"), [[2, "noticeable"]]);

  // Card parts inside one card stay quiet
  const aCardParts = '<template>\n  <a-card>\n    <a-card-meta title="Title" />\n    <a-card-grid>Grid</a-card-grid>\n  </a-card>\n</template>\n';
  assert.deepStrictEqual(cardLines(aCardParts), []);
  const aCardPartsPascal = '<template>\n  <ACard>\n    <ACardMeta title="Title" />\n    <ACardGrid>Grid</ACardGrid>\n  </ACard>\n</template>\n';
  assert.deepStrictEqual(cardLines(aCardPartsPascal), []);
});

test("nested-cards flags PrimeNG p-card nesting, not other p- tags inside one card (issue #280)", () => {
  const cardLines = (src, file = "Plans.component.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => [f.line, f.severity]);
  // Issue #280 repro:
  const repro = [
    '<p-card header="Plans">',
    '  <p-card header="Pro">Pro plan</p-card>',
    "</p-card>",
  ].join("\n");
  assert.deepStrictEqual(cardLines(repro), [[1, "noticeable"]]);

  // Without attributes, and with the inner card a few levels down
  assert.deepStrictEqual(cardLines("<p-card>\n  <div>\n    <p-card>Pro plan</p-card>\n  </div>\n</p-card>\n"), [[1, "noticeable"]]);

  // A single card, sibling cards and other PrimeNG tags inside one card stay quiet
  assert.deepStrictEqual(cardLines('<p-card header="Pro">Pro plan</p-card>\n'), []);
  assert.deepStrictEqual(cardLines('<p-card header="Pro">Pro</p-card>\n<p-card header="Team">Team</p-card>\n'), []);
  assert.deepStrictEqual(cardLines('<p-card header="Pro">\n  <p-tag value="New" />\n  <p-button label="Buy" />\n</p-card>\n'), []);
  // A longer tag that starts with p-card is not a card
  assert.deepStrictEqual(cardLines("<p-card>\n  <p-cardlist>Plans</p-cardlist>\n</p-card>\n"), []);

  // The existing cards keep working
  assert.deepStrictEqual(cardLines("<mat-card>\n  <mat-card>Pro plan</mat-card>\n</mat-card>\n"), [[1, "noticeable"]]);
});

test("nested-cards flags NG-ZORRO nz-card nesting, not its card parts (issue #326)", () => {
  const cardLines = (src, file = "plans.component.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => [f.line, f.severity]);
  // Issue #326 repro:
  const repro = [
    '<nz-card nzTitle="Plans">',
    '  <nz-card nzTitle="Pro">$9</nz-card>',
    "</nz-card>",
  ].join("\n");
  assert.deepStrictEqual(cardLines(repro), [[1, "noticeable"]]);

  // Without attributes, and with the inner card a few levels down
  assert.deepStrictEqual(cardLines("<nz-card>\n  <div>\n    <nz-card>Pro plan</nz-card>\n  </div>\n</nz-card>\n"), [[1, "noticeable"]]);

  // A single card with its parts stays quiet: card parts are not cards
  assert.deepStrictEqual(cardLines('<nz-card nzTitle="Pro">$9</nz-card>\n'), []);
  assert.deepStrictEqual(cardLines('<nz-card>\n  <nz-card-meta nzTitle="Pro" nzDescription="$9"></nz-card-meta>\n</nz-card>\n'), []);
  assert.deepStrictEqual(cardLines('<nz-card>\n  <nz-card-tab>\n    <nz-tabset></nz-tabset>\n  </nz-card-tab>\n</nz-card>\n'), []);
  // Sibling cards and other NG-ZORRO tags inside one card stay quiet
  assert.deepStrictEqual(cardLines('<nz-card nzTitle="Pro">$9</nz-card>\n<nz-card nzTitle="Team">$29</nz-card>\n'), []);
  assert.deepStrictEqual(cardLines('<nz-card nzTitle="Pro">\n  <nz-tag>New</nz-tag>\n  <button nz-button>Buy</button>\n</nz-card>\n'), []);

  // The existing cards keep working
  assert.deepStrictEqual(cardLines("<mat-card>\n  <mat-card>Pro plan</mat-card>\n</mat-card>\n"), [[1, "noticeable"]]);
});

test("nested-cards flags TDesign t-card and TCard nesting, not sibling cards or other t- tags (issue #343)", () => {
  const cardLines = (src, file = "Plans.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => [f.line, f.severity]);
  // Issue #343 repro:
  const repro = [
    "<template>",
    '  <t-card title="Plans">',
    '    <t-card title="Pro">$9</t-card>',
    "  </t-card>",
    "</template>",
    "",
  ].join("\n");
  assert.deepStrictEqual(cardLines(repro), [[2, "noticeable"]]);

  // PascalCase TCard nested inside TCard
  assert.deepStrictEqual(cardLines("<TCard>\n  <TCard>Pro plan</TCard>\n</TCard>\n", "Plans.tsx"), [[1, "noticeable"]]);

  // TDesign exposes the same card as both kebab-case and PascalCase.
  assert.deepStrictEqual(cardLines("<t-card>\n  <TCard />\n</t-card>\n"), [[1, "noticeable"]]);

  // Sibling cards stay quiet
  assert.deepStrictEqual(cardLines('<t-card title="Pro">$9</t-card>\n<t-card title="Team">$29</t-card>\n'), []);
  assert.deepStrictEqual(cardLines('<t-card title="Pro">$9</t-card >\n<t-card title="Team">$29</t-card>\n'), []);

  // A single card with other TDesign tags inside stays quiet
  assert.deepStrictEqual(cardLines('<t-card title="Pro">\n  <t-tag>New</t-tag>\n  <t-button>Buy</t-button>\n</t-card>\n'), []);
});

test("nested-cards flags Shoelace sl-card nesting, not other sl- tags inside one card (issue #342)", () => {
  const cardLines = (src, file = "plans.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => [f.line, f.severity]);
  // Issue #342 repro:
  assert.deepStrictEqual(cardLines("<sl-card>\n  <sl-card>Pro plan</sl-card>\n</sl-card>\n"), [[1, "noticeable"]]);

  // With attributes, and with the inner card a few levels down
  assert.deepStrictEqual(cardLines('<sl-card class="plans">\n  <div>\n    <sl-card class="pro">Pro plan</sl-card>\n  </div>\n</sl-card>\n'), [[1, "noticeable"]]);

  // A single card, sibling cards and other Shoelace tags inside one card stay quiet
  assert.deepStrictEqual(cardLines("<sl-card>Pro plan</sl-card>\n"), []);
  assert.deepStrictEqual(cardLines("<sl-card>Pro</sl-card>\n<sl-card>Team</sl-card>\n"), []);
  assert.deepStrictEqual(cardLines('<sl-card>\n  <div slot="header">Pro</div>\n  <sl-badge>New</sl-badge>\n  <sl-button slot="footer">Buy</sl-button>\n</sl-card>\n'), []);

  // The existing cards keep working
  assert.deepStrictEqual(cardLines("<mat-card>\n  <mat-card>Pro plan</mat-card>\n</mat-card>\n"), [[1, "noticeable"]]);
});

test("nested-cards reads opening tags with tagEnd so arrows or > in props do not misread sibling cards", () => {
  const rulesFor = (src, file = "a.tsx") => scanSource(src, file).filter((f) => f.rule === "nested-cards").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<Card onClick={() => open()} />\n<Card><p>Second</p></Card>\n"), []);
  assert.deepStrictEqual(rulesFor('<Card title="a > b" />\n<Card><p>Second</p></Card>\n'), []);
  assert.deepStrictEqual(rulesFor("<Card disabled={count > 0} />\n<Card><p>Second</p></Card>\n"), []);
  // Real nested cards with arrows or nested JSX in props still flag.
  assert.deepStrictEqual(rulesFor("<Card onClick={() => open()}>\n  <Card><p>Inner</p></Card>\n</Card>\n"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor("<Card onClick={() => open()}>\n  <Card />\n</Card>\n"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor("<Card header={<span />}>\n  <Card><p>Inner</p></Card>\n</Card>\n"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor('<ion-card title="a > b"><ion-card></ion-card></ion-card>\n', "a.html"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor('<Card title="<Card>Example</Card>">Only one card</Card>'), []);
  assert.deepStrictEqual(rulesFor('<Card><span title="<Card>Example</Card>">Text</span></Card>'), []);
  assert.deepStrictEqual(rulesFor('<Card><span title="<Card>Example</Card>" /><Card /></Card>'), ["nested-cards"]);
  // JSX comparisons before a real nested element must not consume that element
  // as part of a false opening-tag candidate.
  assert.deepStrictEqual(rulesFor("<Card>{count < limit && <Card />}</Card>"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor("<Card>{count<limit&&<Card/>}</Card>"), ["nested-cards"]);
  // JSX inside brace-valued attributes is rendered as a child and counts;
  // text that merely looks like JSX inside an expression string does not.
  assert.deepStrictEqual(rulesFor("<Card><div children={<Card />} /></Card>"), ["nested-cards"]);
  assert.deepStrictEqual(rulesFor('<Card><div children={"<Card />"} /></Card>'), []);
});

test("nested-cards flags a class card and a card component nested in each other", () => {
  const lines = (src, file = "Plans.tsx") => scanSource(src, file).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  // The two ways of writing a card nest with each other, not only with themselves.
  assert.deepStrictEqual(
    lines('export const A = () => (\n  <Card>\n    <div className="rounded-xl border bg-card p-4 shadow-sm">Pro plan</div>\n  </Card>\n);\n'),
    [2],
  );
  assert.deepStrictEqual(
    lines('export const A = () => (\n  <div className="rounded-xl border bg-card p-6 shadow-sm">\n    <Card>Pro plan</Card>\n  </div>\n);\n'),
    [2],
  );
  assert.deepStrictEqual(lines('<div class="card">\n  <div>\n    <n-card>Pro plan</n-card>\n  </div>\n</div>\n', "plans.html"), [1]);
  // Sibling cards written one way each stay quiet.
  assert.deepStrictEqual(lines('<Card>Pro</Card>\n<div className="rounded-xl border shadow-sm">Team</div>\n'), []);
  // Card parts, bordered boxes with no shadow, and pills are not cards in either form.
  assert.deepStrictEqual(lines('<Card>\n  <div className="card-header">Plan</div>\n  <div className="rounded-xl border p-4">tag</div>\n</Card>\n'), []);
  assert.deepStrictEqual(lines('<div className="rounded-full border shadow-lg">\n  <Card>Pro</Card>\n</div>\n'), []);
  // FAST names its card the same way.
  assert.deepStrictEqual(scanSource('<fast-card><fast-card>x</fast-card></fast-card>\n', "a.html", { kind: "web" }).map((f) => f.rule), ["nested-cards"]);
  assert.deepStrictEqual(scanSource('<fast-card>x</fast-card>\n', "a.html", { kind: "web" }).map((f) => f.rule), []);
});

test("img-no-alt accepts Angular [alt] bindings and Svelte {alt} shorthand", () => {
  const rulesFor = (src, file) => scanSource(src, file).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<img [src]="u.avatar" [alt]="u.name">\n', "a.component.html"), []);
  assert.deepStrictEqual(rulesFor('<img [src]="u.avatar" [attr.alt]="u.name">\n', "a.component.html"), []);
  assert.deepStrictEqual(rulesFor("<img {src} {alt} />\n", "A.svelte"), []);
  // Plain alt and Vue :alt keep working, and a missing alt is still reported.
  assert.deepStrictEqual(rulesFor('<img src="x.png" alt="hi">\n', "a.html"), []);
  assert.deepStrictEqual(rulesFor('<img :src="u" :alt="n">\n', "a.vue"), []);
  // HTML-style bare alt attributes count as an empty alt value across web templates.
  assert.deepStrictEqual(rulesFor('<img src="divider.png" alt>\n', "a.html"), []);
  assert.deepStrictEqual(rulesFor('<img src="divider.png" alt />\n', "a.vue"), []);
  assert.deepStrictEqual(rulesFor('<img src="divider.png" alt/>\n', "A.svelte"), []);
  assert.deepStrictEqual(rulesFor('<img src="divider.png" alt>\n', "a.astro"), []);
  assert.deepStrictEqual(rulesFor('<img alt src="divider.png">\n', "index.html"), []);
  assert.deepStrictEqual(rulesFor('<img src="divider.png" alt />\n', "index.html"), []);
  assert.deepStrictEqual(rulesFor('<img src="photo.png">\n', "index.html"), ["img-no-alt"]);
  // JSX treats a bare alt as true rather than useful alternative text.
  assert.deepStrictEqual(rulesFor('<img src="divider.png" alt />\n', "a.jsx"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img [src]="u.avatar">\n', "a.component.html"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor("<img {src} />\n", "A.svelte"), ["img-no-alt"]);
});

test("img-no-alt ignores the word alt inside other attribute values (issue #262)", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "web" }).map((f) => f.rule);
  // Issue #262 repro:
  assert.deepStrictEqual(rulesFor('<img src="/hero.png" class="card alt wide" />\n', "Gallery.html"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="/team.png" title="Use alt text" />\n', "Gallery.html"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor('<img src="/team.png" title=\'Use alt text\' />\n', "Gallery.html"), ["img-no-alt"]);
  // Quiet cases: real bare alt, alt="", alt="Team", bound :alt, [alt], {alt}
  assert.deepStrictEqual(rulesFor('<img src="/a.png" alt>\n', "Gallery.html"), []);
  assert.deepStrictEqual(rulesFor('<img src="/a.png" alt="" />\n', "Gallery.html"), []);
  assert.deepStrictEqual(rulesFor('<img src="/a.png" alt="Team" />\n', "Gallery.html"), []);
  assert.deepStrictEqual(rulesFor('<img :src="u" :alt="n" />\n', "Gallery.vue"), []);
  assert.deepStrictEqual(rulesFor('<img [src]="u" [alt]="n" />\n', "Gallery.component.html"), []);
  assert.deepStrictEqual(rulesFor('<img {src} {alt} />\n', "Gallery.svelte"), []);
  // A real alt alongside class="card alt wide" stays quiet
  assert.deepStrictEqual(rulesFor('<img src="/hero.png" class="card alt wide" alt="Hero" />\n', "Gallery.html"), []);
  assert.deepStrictEqual(rulesFor('<img src="/hero.png" alt class="card alt wide" />\n', "Gallery.html"), []);
  assert.deepStrictEqual(rulesFor('<img src="/hero.png" class = "card alt wide" />\n', "Gallery.html"), ["img-no-alt"]);
  assert.deepStrictEqual(rulesFor("<img src={src} title={`Bob's photo`} alt class='thumb' />\n", "Thumb.svelte"), []);
});

test("img-no-alt flags Nuxt Image's NuxtImg and NuxtPicture without alt, also kebab-case", () => {
  const altLines = (src) => scanSource(src, "Hero.vue", { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #203: the repro.
  assert.deepStrictEqual(altLines('<template>\n  <NuxtImg src="/hero.png" />\n  <NuxtPicture src="/team.png" />\n</template>\n'), [2, 3]);
  assert.deepStrictEqual(altLines('<nuxt-img src="/hero.png" />\n<nuxt-picture src="/team.png" />\n'), [1, 2]);
  assert.deepStrictEqual(altLines('<NuxtImg src="/hero.png" alt="Team photo" />\n'), []);
  assert.deepStrictEqual(altLines('<NuxtPicture src="/divider.png" alt="" />\n'), []);
  assert.deepStrictEqual(altLines('<nuxt-img :src="photo.url" :alt="photo.caption" />\n'), []);
});

test("img-no-alt flags Vuetify's v-img and VImg without alt", () => {
  const altLines = (src) => scanSource(src, "Hero.vue", { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #229: the repro.
  assert.deepStrictEqual(altLines('<template>\n  <v-img src="/hero.png" />\n  <VImg src="/team.png" />\n</template>\n'), [2, 3]);
  assert.deepStrictEqual(altLines('<v-img src="/hero.png" alt="Team photo" />\n'), []);
  assert.deepStrictEqual(altLines('<VImg src="/divider.png" alt="" />\n'), []);
  assert.deepStrictEqual(altLines('<v-img :src="photo.url" :alt="photo.caption" />\n'), []);
  assert.deepStrictEqual(altLines('<v-img-gallery src="/hero.png" />\n'), []);
});

test("img-no-alt flags Ionic's ion-img and IonImg without alt (issue #235)", () => {
  const altLines = (src, file = "Hero.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #235: the repro.
  assert.deepStrictEqual(altLines('<template>\n  <ion-img src="/hero.png" />\n  <IonImg src="/team.png" />\n</template>\n'), [2, 3]);
  assert.deepStrictEqual(altLines('<ion-img src="/hero.png" alt="Team photo" />\n'), []);
  assert.deepStrictEqual(altLines('<IonImg src="/divider.png" alt="" />\n'), []);
  assert.deepStrictEqual(altLines('<ion-img :src="photo.url" :alt="photo.caption" />\n'), []);
  assert.deepStrictEqual(altLines('<IonImg src="/hero.png" alt={caption} />\n', "Hero.tsx"), []);
  assert.deepStrictEqual(altLines('<ion-img-viewer src="/hero.png" />\n'), []);
});

test("img-no-alt flags Quasar's q-img and Element Plus's el-image without alt", () => {
  const altLines = (src, file = "Gallery.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  assert.deepStrictEqual(altLines('<template>\n  <q-img src="/hero.png" />\n  <QImg src="/team.png" />\n  <el-image src="/group.png" />\n  <ElImage src="/office.png" />\n</template>\n'), [2, 3, 4, 5]);
  assert.deepStrictEqual(altLines('<q-img src="/hero.png" alt="Team photo" />\n'), []);
  assert.deepStrictEqual(altLines('<QImg src="/hero.png" alt="" />\n'), []);
  assert.deepStrictEqual(altLines('<el-image src="/hero.png" alt="Team photo" />\n'), []);
  assert.deepStrictEqual(altLines('<ElImage src="/hero.png" alt="" />\n'), []);
  assert.deepStrictEqual(altLines('<q-img :src="photo.url" :alt="photo.caption" />\n'), []);
  assert.deepStrictEqual(altLines('<el-image :src="photo.url" :alt="photo.caption" />\n'), []);
  assert.deepStrictEqual(altLines('<el-image-viewer src="/hero.png" />\n'), []);
});

test("img-no-alt checks PrimeNG p-image in Angular templates (issue #303)", () => {
  const template = [
    '<p-image src="/hero.png" width="250" preview />',
    '<p-image src="/hero.png" alt="Hero" />',
    '<p-image src="/decoration.png" alt="" />',
    '<p-image src="/hero.png" [alt]="title" />',
    '<p-image-compare />',
  ].join("\n");
  const findings = scanSource(template, "hero.component.html", { kind: "web" });
  assert.deepStrictEqual(findings.filter((f) => f.rule === "img-no-alt").map((f) => f.line), [1]);
});

test("img-no-alt flags Astro's Picture component without alt (issue #268)", () => {
  const altLines = (src, file = "Hero.astro") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #268 repro:
  const repro = [
    "---",
    'import { Picture } from "astro:assets";',
    'import hero from "../hero.png";',
    "---",
    '<Picture src={hero} formats={["avif", "webp"]} />',
  ].join("\n");
  assert.deepStrictEqual(altLines(repro), [5]);

  // Alt forms stay quiet
  assert.deepStrictEqual(altLines('<Picture src={hero} alt="Team photo" />\n'), []);
  assert.deepStrictEqual(altLines('<Picture src={hero} alt="" />\n'), []);
  assert.deepStrictEqual(altLines('<Picture src={hero} alt={caption} />\n'), []);
  assert.deepStrictEqual(altLines('<Picture src={hero} {...props} />\n'), []);

  // HTML <picture> is lowercase and handled by its child <img>
  assert.deepStrictEqual(altLines('<picture><img src="/hero.png" alt="Hero" /></picture>\n'), []);

  // Missing src or unrelated component starting with Picture stays quiet
  assert.deepStrictEqual(altLines('<Picture formats={["avif"]} />\n'), []);
  assert.deepStrictEqual(altLines('<PictureFrame items={items} />\n'), []);
});

test("img-no-alt flags next-cloudinary's CldImage and LazyLoadImage without alt", () => {
  const altLines = (src) => scanSource(src, "Gallery.tsx", { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  for(const open of ['<CldImage src="samples/hero" width="960" height="600"', "<LazyLoadImage src={photo.url} effect=\"blur\""]) {
    assert.deepStrictEqual(altLines(`${open} />\n`), [1], open);
    assert.deepStrictEqual(altLines(`${open} alt="Hero" />\n`), [], open);
    assert.deepStrictEqual(altLines(`${open} alt="" />\n`), [], open);
    assert.deepStrictEqual(altLines(`${open} alt={photo.caption} />\n`), [], open);
    assert.deepStrictEqual(altLines(`${open} {...props} />\n`), [], open);
  }

  assert.deepStrictEqual(altLines("<CldImageGrid items={items} />\n"), []);
  assert.deepStrictEqual(altLines("<LazyLoadImageList items={items} />\n"), []);
});

test("img-no-alt flags Gatsby's StaticImage and GatsbyImage without alt (issue #285)", () => {
  const altLines = (src, file = "Hero.jsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #285 repro: the tags are flagged, the import line is not.
  const repro = [
    'import { StaticImage, GatsbyImage } from "gatsby-plugin-image";',
    "",
    "export const Hero = ({ image }) => (",
    "  <>",
    '    <StaticImage src="../images/hero.png" />',
    "    <GatsbyImage image={image} />",
    "  </>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(altLines(repro), [5, 6]);
  assert.deepStrictEqual(altLines(repro, "Hero.tsx"), [5, 6]);

  // Alt forms stay quiet
  for (const open of ['<StaticImage src="../images/hero.png"', "<GatsbyImage image={image}"]) {
    assert.deepStrictEqual(altLines(`${open} alt="Hero" />\n`), [], open);
    assert.deepStrictEqual(altLines(`${open} alt="" />\n`), [], open);
    assert.deepStrictEqual(altLines(`${open} alt={title} />\n`), [], open);
    assert.deepStrictEqual(altLines(`${open} {...props} />\n`), [], open);
    // Other props do not stand in for alt
    assert.deepStrictEqual(altLines(`${open} placeholder="blurred" layout="fullWidth" />\n`), [1], open);
  }

  // A component whose name only starts the same way stays quiet
  assert.deepStrictEqual(altLines('<StaticImageGrid items={items} />\n'), []);
  assert.deepStrictEqual(altLines('<GatsbyImageList items={items} />\n'), []);
});

test("img-no-alt flags SvelteKit's enhanced:img without alt (issue #304)", () => {
  const altLines = (src, file = "Hero.svelte") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #304 repro:
  const repro = [
    "<script>",
    '  let title = "Hero";',
    "</script>",
    "",
    '<enhanced:img src="./hero.png" />',
  ].join("\n");
  assert.deepStrictEqual(altLines(repro), [5]);

  // Alt forms (including Svelte {alt} shorthand) stay quiet
  assert.deepStrictEqual(altLines('<enhanced:img src="./hero.png" alt="Hero" />\n'), []);
  assert.deepStrictEqual(altLines('<enhanced:img src="./hero.png" alt="" />\n'), []);
  assert.deepStrictEqual(altLines('<enhanced:img src="./hero.png" alt={title} />\n'), []);
  assert.deepStrictEqual(altLines('<enhanced:img src="./hero.png" {alt} />\n'), []);
  assert.deepStrictEqual(altLines('<enhanced:img src="./hero.png" {...props} />\n'), []);

  // Plain <img> still works and unrelated enhanced:* tags stay quiet
  assert.deepStrictEqual(altLines('<img src="./hero.png" />\n'), [1]);
  assert.deepStrictEqual(altLines('<img src="./hero.png" alt="Hero" />\n'), []);
  assert.deepStrictEqual(altLines('<enhanced:img-wrapper src="./hero.png" />\n'), []);
});

test("img-no-alt flags Naive UI's n-image and Ant Design Vue's a-image without alt (issue #325)", () => {
  const altLines = (src, file = "Gallery.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // Issue #325 repro:
  const repro = [
    "<template>",
    '  <n-image src="/hero.png" width="200" />',
    '  <a-image src="/team.png" :width="200" />',
    "</template>",
  ].join("\n");
  assert.deepStrictEqual(altLines(repro), [2, 3]);

  for (const tag of ["n-image", "NImage", "a-image", "AImage"]) {
    assert.deepStrictEqual(altLines(`<${tag} src="/hero.png" />\n`), [1], tag);
    assert.deepStrictEqual(altLines(`<${tag} src="/hero.png" width="200"></${tag}>\n`), [1], tag);
    // Alt forms stay quiet
    assert.deepStrictEqual(altLines(`<${tag} src="/hero.png" alt="Hero" />\n`), [], tag);
    assert.deepStrictEqual(altLines(`<${tag} src="/hero.png" alt="" />\n`), [], tag);
    assert.deepStrictEqual(altLines(`<${tag} :src="photo.url" :alt="title" />\n`), [], tag);
  }

  // Longer tags that start the same way are not images
  assert.deepStrictEqual(altLines('<n-image-group>\n  <n-image src="/a.png" alt="A" />\n</n-image-group>\n'), []);
  assert.deepStrictEqual(altLines('<a-image-preview-group>\n  <a-image src="/a.png" alt="A" />\n</a-image-preview-group>\n'), []);
  assert.deepStrictEqual(altLines("<NImageGroup>\n  <NImage src=\"/a.png\" alt=\"A\" />\n</NImageGroup>\n"), []);
  assert.deepStrictEqual(altLines("<AImagePreviewGroup>\n  <AImage src=\"/a.png\" alt=\"A\" />\n</AImagePreviewGroup>\n"), []);
  // The group does not stand in for its images
  assert.deepStrictEqual(altLines('<n-image-group>\n  <n-image src="/a.png" />\n</n-image-group>\n'), [2]);

  // The existing kit images keep working
  assert.deepStrictEqual(altLines('<el-image src="/hero.png" />\n'), [1]);
});

test("placeholder-label reads Formik's Field", () => {
  const rulesFor = (src) => scanSource(src, "SignUp.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Field name="email" placeholder="you@x.com" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<FastField name="email" placeholder="you@x.com" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Field name="email" placeholder="you@x.com" label="Email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<Field.Input name="email" placeholder="you@x.com" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Field.Input name="email" placeholder="you@x.com" label="Email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<NumberInput placeholder="0" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<NumberInput placeholder="0" label="Age" />\n'), []);
  assert.deepStrictEqual(rulesFor('<PasswordInput placeholder="Password" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<PasswordInput placeholder="Password" label="Password" />\n'), []);
  assert.deepStrictEqual(rulesFor('<DateInput placeholder="Pick a date" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<TimeInput placeholder="10:00" label="Start" />\n'), []);
  assert.deepStrictEqual(rulesFor('<Input.TextArea placeholder="Bio" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Input.Search placeholder="Search" label="Search" />\n'), []);
  assert.deepStrictEqual(rulesFor('<TextareaAutosize placeholder="Bio" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<InputBase placeholder="Email" label="Email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<OutlinedInput placeholder="Email" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<FilledInput placeholder="Email" label="Email" />\n'), []);
  // A FormControl with an InputLabel labels the field inside (MUI).
  assert.deepStrictEqual(rulesFor('<FormControl><InputLabel>Email</InputLabel><OutlinedInput placeholder="you@x.com" /></FormControl>\n'), []);
  assert.deepStrictEqual(rulesFor('<FormControl><OutlinedInput placeholder="you@x.com" /></FormControl>\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<InputTextarea placeholder="Bio" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<InputTextarea placeholder="Bio" label="Bio" />\n'), []);
});

test("placeholder-label reads Headless UI's Field wrapper (issue #1878 sibling)", () => {
  const rulesFor = (src) => scanSource(src, "Profile.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Field><Label>Email</Label><Input placeholder="a@b.c" /></Field>\n'), []);
  assert.deepStrictEqual(rulesFor('<Input placeholder="a@b.c" />\n'), ["placeholder-label"]);
});

test("placeholder-label reads Mantine's Input.Wrapper (issue #1878 sibling)", () => {
  const rulesFor = (src) => scanSource(src, "Profile.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Input.Wrapper label="Email"><Input placeholder="a@b.c" /></Input.Wrapper>\n'), []);
  assert.deepStrictEqual(rulesFor('<Input.Wrapper><Input placeholder="a@b.c" /></Input.Wrapper>\n'), ["placeholder-label"]);
  // An explicitly empty JSX label supplies no label (review).
  assert.deepStrictEqual(rulesFor('<Input.Wrapper label={null}><Input placeholder="a@b.c" /></Input.Wrapper>\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Input.Wrapper label={false}><Input placeholder="a@b.c" /></Input.Wrapper>\n'), ["placeholder-label"]);
});

test("placeholder-label reads an aria-label MUI passes through inputProps or slotProps", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx", { kind: "web" }).map((f) => f.rule);
  for (const src of [
    `<InputBase sx={{ flex: 1 }} placeholder="Search Google Maps" inputProps={{ 'aria-label': 'search google maps' }} />\n`,
    '<OutlinedInput placeholder="Email" slotProps={{ input: { "aria-label": "Email" } }} />\n',
    '<Input placeholder="Email" inputProps={{ "aria-labelledby": "email-label" }} />\n',
  ]) {
    assert.deepStrictEqual(rulesFor(src), [], src);
  }

  assert.deepStrictEqual(rulesFor('<InputBase placeholder="Search" inputProps={{ maxLength: 20 }} />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<input placeholder="Search" data-x={{ "aria-label": "x" }} />\n'), ["placeholder-label"]);
});

test("placeholder-label reads MUI's TextField and Vuetify's v-text-field", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<TextField placeholder="Email" fullWidth />\n', "a.tsx"), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<v-text-field placeholder="Email" />\n', "a.vue"), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<v-textarea placeholder="Bio" />\n', "a.vue"), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<VTextarea label="Bio" placeholder="Tell us about yourself" />\n', "a.vue"), []);
  assert.deepStrictEqual(rulesFor('<VTextField placeholder="Email" />\n', "a.vue"), ["placeholder-label"]);
  // #1765: also check Element Plus, Quasar, Ant Design Vue, Naive UI and PrimeVue.
  for (const tag of ["el-input", "ElInput", "q-input", "QInput", "a-input", "AInput", "n-input", "NInput", "InputText"]) {
    assert.deepStrictEqual(rulesFor(`<${tag} placeholder="Search orders" />\n`, "a.vue"), ["placeholder-label"], tag);
    const plainLabel = tag === "q-input" || tag === "QInput" ? [] : ["placeholder-label"];
    assert.deepStrictEqual(rulesFor(`<${tag} label="Search orders" placeholder="Search orders" />\n`, "a.vue"), plainLabel, tag);
    assert.deepStrictEqual(rulesFor(`<${tag} aria-label="Search orders" placeholder="Search orders" />\n`, "a.vue"), [], tag);
  }
  assert.deepStrictEqual(rulesFor('<el-form-item label="Email"><el-input placeholder="you@example.com" /></el-form-item>\n', "a.vue"), []);
  assert.deepStrictEqual(rulesFor('<el-form-item><el-input placeholder="you@example.com" /></el-form-item>\n', "a.vue"), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<q-input-extra placeholder="Search orders" />\n', "a.vue"), []);
  for (const [src, file] of [
    ['<TextField label="Email" placeholder="you@x.com" />\n', "a.tsx"],
    ['<TextField label={t("email")} placeholder="you@x.com" />\n', "a.tsx"],
    ['<label htmlFor="e">Email</label><TextField id="e" placeholder="you@x.com" />\n', "a.tsx"],
    ['<FormControl><InputLabel>Email</InputLabel><TextField placeholder="you@x.com" /></FormControl>\n', "a.tsx"],
    ['<TextFieldset placeholder="x" />\n', "a.tsx"],
    ['<v-text-field label="Email" placeholder="you@x.com" />\n', "a.vue"],
    [`<v-text-field :label="t('email')" placeholder="you@x.com" />\n`, "a.vue"],
    ['<v-text-field v-bind:label="lbl" placeholder="you@x.com" />\n', "a.vue"],
    [`<ion-input :label="t('email')" placeholder="you@x.com"></ion-input>\n`, "a.vue"],
  ]) {
    assert.deepStrictEqual(rulesFor(src, file), [], src);
  }
});

test("placeholder-label reads a label carried by the form item", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Form.Item label="Email"><Input placeholder="you@x.com" /></Form.Item>\n', "a.tsx"), []);
  assert.deepStrictEqual(rulesFor('<el-form-item label="Email"><el-input placeholder="you@x.com" /></el-form-item>\n', "a.vue"), []);
  assert.deepStrictEqual(rulesFor('<a-form-item label="Email"><a-input placeholder="you@x.com" /></a-form-item>\n', "a.vue"), []);
  // No label prop, or an empty one, still reports.
  assert.deepStrictEqual(rulesFor('<Form.Item><Input placeholder="you@x.com" /></Form.Item>\n', "a.tsx"), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Form.Item label=""><Input placeholder="you@x.com" /></Form.Item>\n', "a.tsx"), ["placeholder-label"]);
});

test("placeholder-label reads the label of a Fluent UI <Field> wrapper (issue #1878)", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Field label="Name" hint="Your full name">\n  <Input placeholder="Ada Lovelace" />\n</Field>\n'), []);
  assert.deepStrictEqual(rulesFor('<Field label="Bio">\n  <Textarea placeholder="A line about you" />\n</Field>\n'), []);
  // A <Field> with no label, an empty one, and Formik's self-closing <Field> still report.
  assert.deepStrictEqual(rulesFor('<Field hint="Your full name">\n  <Input placeholder="Ada Lovelace" />\n</Field>\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Field label="">\n  <Input placeholder="Ada Lovelace" />\n</Field>\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Field name="email" placeholder="you@example.com" />\n'), ["placeholder-label"]);
  // A self-closing <Field /> inside a bound form item is the labelled control, not a nested wrapper.
  const vue = (src) => scanSource(src, "a.vue", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(vue('<el-form-item :label="name"><Field name="email" placeholder="Email" /></el-form-item>\n'), []);
  assert.deepStrictEqual(vue('<el-form-item :label="group"><el-form-item><el-input placeholder="Email" /></el-form-item></el-form-item>\n'), ["placeholder-label"]);
  // Many unclosed tags that all end at one far "/>" stay fast and keep reporting.
  for (const tag of ["<Field ", "<el-form-item "]) {
    const started = Date.now();
    assert.deepStrictEqual(vue(`<el-form-item :label="name"><el-input placeholder="x" />${tag.repeat(20000)}/></el-form-item>\n`), ["placeholder-label"]);
    assert.ok(Date.now() - started < 5000, `took ${Date.now() - started} ms`);
  }
});

test("placeholder-label recognizes bound Vue form item labels (issue #1765)", () => {
  const hits = (src) => scanSource(src, "a.vue", { kind: "web" }).filter((f) => f.rule === "placeholder-label").length;
  for (const [wrapper, field] of [
    ["el-form-item", "el-input"], ["ElFormItem", "ElInput"],
    ["a-form-item", "a-input"], ["AFormItem", "AInput"],
    ["n-form-item", "n-input"], ["NFormItem", "NInput"],
  ]) {
    for (const bound of [":label", "v-bind:label"]) {
      assert.equal(hits(`<${wrapper} ${bound}="'Email'"><${field} placeholder="Email" /></${wrapper}>`), 0, wrapper);
      assert.equal(hits(`<${wrapper} ${bound}="t('email')"><${field} placeholder="Email" /></${wrapper}>`), 0, wrapper);
      assert.equal(hits(`<${wrapper} ${bound}="' '"><${field} placeholder="Email" /></${wrapper}>`), 1, wrapper);
      assert.equal(hits(`<${wrapper} ${bound}="null"><${field} placeholder="Email" /></${wrapper}>`), 1, wrapper);
    }
    assert.equal(hits(`<${wrapper} title=":label='fake'"><${field} placeholder="Email" /></${wrapper}>`), 1, wrapper);
    assert.equal(hits(`<${wrapper} :label="emailLabel"><${field} /><${field} placeholder="Phone" /></${wrapper}>`), 1, wrapper);
  }
});

test("placeholder-label counts other value controls in bound Vue form items (issue #1765)", () => {
  const hits = (src) => scanSource(src, "a.vue", { kind: "web" }).filter((f) => f.rule === "placeholder-label").length;
  for (const [wrapper, input, companion] of [
    ["el-form-item", "el-input", "el-select"],
    ["ElFormItem", "ElInput", "ElDatePicker"],
    ["a-form-item", "a-input", "a-select"],
    ["NFormItem", "NInput", "NSelect"],
    ["t-form-item", "InputText", "TTimePicker"],
  ]) {
    assert.equal(hits(`<${wrapper} :label="group"><${input} placeholder="Email" /><${companion} /></${wrapper}>`), 1, companion);
    assert.equal(hits(`<${wrapper} :label="email"><${input} placeholder="Email" /><${companion}-note /></${wrapper}>`), 0, companion);
  }
  assert.equal(hits('<el-form-item :label="email"><el-input placeholder="Email" /><span>Hint</span><button>Clear</button></el-form-item>'), 0);
  assert.equal(hits('<el-form-item :label="group"><el-input placeholder="Email" /><select aria-label="Country"></select></el-form-item>'), 1);
  assert.equal(hits('<el-select placeholder="Choose" />'), 0, "companion tags are counted, not reported as inputs");
});

test("placeholder-label ignores statically hidden Quasar label slots (issue #1765)", () => {
  const hits = (src) => scanSource(`<q-input label-slot placeholder="Email">${src}</q-input>`, "a.vue", { kind: "web" }).filter((f) => f.rule === "placeholder-label").length;
  for (const src of [
    '<template #label v-if="false">Email</template>',
    '<template #label v-show="false"><b>Email</b></template>',
    "<template #label><span v-if='false'>Email</span></template>",
    '<template #label><span v-show="false"><b>{{ emailLabel }}</b></span></template>',
    '<template #label><div v-if="false"><span v-show="true">Email</span></div></template>',
    '<template #label><span v-if="0">Email</span></template>',
    '<template #label><span v-if="true" v-show="false">Email</span></template>',
  ]) assert.equal(hits(src), 1, src);
  for (const src of [
    '<template #label v-if="true">Email</template>',
    '<template #label><span v-show="mayShow">Email</span></template>',
    '<template #label><span v-if="false">Hidden</span><b>Email</b></template>',
    '<template #label><span v-show="false">Hidden</span><b>{{ emailLabel }}</b></template>',
    `<template #label><span title='v-if="false"'>Email</span></template>`,
  ]) assert.equal(hits(src), 0, src);
});

test("placeholder-label requires an enabled, populated Quasar label slot (issue #1765)", () => {
  const hits = (src) => scanSource(src, "a.vue", { kind: "web" }).filter((f) => f.rule === "placeholder-label").length;
  assert.equal(hits('<q-input label-slot placeholder="Email"><template #label>Email</template></q-input>'), 0);
  assert.equal(hits('<QInput :label-slot="true" placeholder="Email"><template #prepend><QIcon /></template><template v-slot:label><span>Email</span></template></QInput>'), 0);
  assert.equal(hits('<QInput label-slot placeholder="Email"><template #label>{{ emailLabel }}</template></QInput>'), 0);
  for (const src of [
    '<q-input placeholder="Email"><template #label>Email</template></q-input>',
    '<q-input :label-slot="false" placeholder="Email"><template #label>Email</template></q-input>',
    '<q-input title="label-slot" placeholder="Email"><template #label>Email</template></q-input>',
    '<q-input label-slot placeholder="Email" />',
    '<q-input label=" " placeholder="Email" />',
    '<q-input :label="null" placeholder="Email" />',
    '<q-input label-slot placeholder="Email"><template #label> <!-- comment --> </template></q-input>',
    '<q-input label-slot placeholder="Email"><template #label><QIcon /></template></q-input>',
    '<q-input label-slot placeholder="Email"><template #label>{{ null }}</template></q-input>',
    '<q-input label-slot placeholder="Email"><template #prepend><Other><template #label>Email</template></Other></template></q-input>',
    '<q-input label-slot placeholder="Email" /><q-input label-slot><template #label>Other</template></q-input>',
  ]) assert.equal(hits(src), 1, src);
});

test("placeholder-label does not treat PrimeVue styling wrappers as labels (issue #1765)", () => {
  const hits = (src) => scanSource(src, "a.vue", { kind: "web" }).filter((f) => f.rule === "placeholder-label").length;
  for (const wrapper of ["FloatLabel", "IftaLabel"]) {
    assert.equal(hits(`<${wrapper}><InputText id="email" placeholder="Email" /><label for="email">Email</label></${wrapper}>`), 0);
    assert.equal(hits(`<${wrapper}><InputText placeholder="Email" /><label>Email</label></${wrapper}>`), 1);
    assert.equal(hits(`<${wrapper}><InputText aria-label="Email" placeholder="Email" /></${wrapper}>`), 0);
  }
});

test("placeholder-label flags inputs that use a placeholder as their only label", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // The issue's repro.
  assert.deepStrictEqual(rulesFor('<input type="email" placeholder="Email" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<textarea placeholder="Tell us more" />\n'), ["placeholder-label"]);
  // A real label quiets it: aria-label, aria-labelledby, <label for>, wrapping <label>.
  assert.deepStrictEqual(rulesFor('<input type="email" placeholder="Email" aria-label="Email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input placeholder="Email" aria-labelledby="email-label" />\n'), []);
  assert.deepStrictEqual(rulesFor('<label htmlFor="email">Email</label>\n<input id="email" placeholder="Email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<label className={n < 1 ? "a" : "b"} htmlFor="email">Email</label>\n<input id="email" placeholder="Email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<label htmlFor={id}>Email</label>\n<input id={id} placeholder="Email" />\n'), []);
  assert.deepStrictEqual(scanSource('<label :for="fieldId">Email</label>\n<input :id="fieldId" placeholder="Email">\n', "a.vue"), []);
  assert.deepStrictEqual(rulesFor('<label>Email <input placeholder="Email" /></label>\n'), []);
  // A label pointing at a different id does not save the field.
  assert.deepStrictEqual(rulesFor('<label htmlFor="name">Name</label>\n<input id="email" placeholder="Email" />\n'), ["placeholder-label"]);
  // No placeholder, no finding; hidden and submit inputs need no label.
  assert.deepStrictEqual(rulesFor('<input type="email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<input type="hidden" placeholder="token" />\n'), []);
  // A submit input takes no placeholder as its label, and one with no value is
  // vague-button's finding instead (issue #709).
  assert.deepStrictEqual(rulesFor('<input type="submit" placeholder="Send" />\n'), ["vague-button"]);
  assert.deepStrictEqual(rulesFor('<input type="search" placeholder="Search" aria-label="Search" />\n'), []);
  // An arrow function in an attribute does not end the tag early.
  assert.deepStrictEqual(rulesFor('<input placeholder="Email" onChange={() => setEmail(v)} />\n'), ["placeholder-label"]);
});

test("placeholder-label checks Ionic <IonInput> and <ion-input> (issue #1199)", () => {
  const rules = (s, f) => scanSource(s, f, { kind: "mobile" }).filter((x) => x.rule === "placeholder-label").map((x) => x.rule + ":" + x.line);
  assert.deepStrictEqual(rules('<IonInput type="email" placeholder="Email" />\n', "Login.tsx"), ["placeholder-label:1"]);
  assert.deepStrictEqual(rules('<IonTextarea placeholder="Message" />\n', "Contact.tsx"), ["placeholder-label:1"]);
  assert.deepStrictEqual(rules('<ion-input type="email" placeholder="Email"></ion-input>\n', "login.page.html"), ["placeholder-label:1"]);
  assert.deepStrictEqual(rules('<ion-textarea placeholder="Message"></ion-textarea>\n', "contact.page.html"), ["placeholder-label:1"]);
  // A label prop, aria-label, or an <ion-label> in the same <ion-item> labels the field.
  assert.deepStrictEqual(rules('<IonInput label="Email" type="email" placeholder="you@example.com" />\n', "Login.tsx"), []);
  assert.deepStrictEqual(rules('<ion-input label="Email" placeholder="you@example.com"></ion-input>\n', "login.page.html"), []);
  assert.deepStrictEqual(rules('<IonInput aria-label="Email" placeholder="Email" />\n', "Login.tsx"), []);
  assert.deepStrictEqual(rules('<ion-item>\n  <ion-label position="floating">Email</ion-label>\n  <ion-input placeholder="you@example.com"></ion-input>\n</ion-item>\n', "login.page.html"), []);
  assert.deepStrictEqual(rules('<IonItem>\n  <IonLabel>Email</IonLabel>\n  <IonInput placeholder="you@example.com" />\n</IonItem>\n', "Login.tsx"), []);
  // An <ion-item> without an <ion-label> does not label the field.
  assert.deepStrictEqual(rules('<ion-item>\n  <ion-input placeholder="Email"></ion-input>\n</ion-item>\n', "login.page.html"), ["placeholder-label:2"]);
});

test("placeholder-label checks shadcn/ui <Input> and <Textarea> (issue #495)", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // The issue's repro.
  assert.deepStrictEqual(rulesFor('<Input placeholder="Email" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<Textarea placeholder="Message" />\n'), ["placeholder-label"]);
  // The same exemptions as the lowercase tags, with shadcn's <Label>.
  assert.deepStrictEqual(rulesFor('<Input placeholder="Email" aria-label="Email" />\n'), []);
  assert.deepStrictEqual(rulesFor('<Label htmlFor="email">Email</Label>\n<Input id="email" placeholder="you@example.com" />\n'), []);
  // The UI kits' label components take the same htmlFor (#1110).
  assert.deepStrictEqual(rulesFor('<FieldLabel htmlFor="email">Email</FieldLabel>\n<input id="email" placeholder="you@x.com" />\n'), []);
  assert.deepStrictEqual(rulesFor('<FormLabel htmlFor="email">Email</FormLabel>\n<input id="email" placeholder="you@x.com" />\n'), []);
  assert.deepStrictEqual(rulesFor('<InputLabel htmlFor="email">Email</InputLabel>\n<input id="email" placeholder="you@x.com" />\n'), []);
  // A component whose htmlFor points at another id does not label this input.
  assert.deepStrictEqual(rulesFor('<FieldLabel htmlFor="name">Name</FieldLabel>\n<input id="email" placeholder="you@x.com" />\n'), ["placeholder-label"]);
  // An expression id and a literal id are different ids even when the text matches.
  assert.deepStrictEqual(rulesFor('<label htmlFor={emailId}>Email</label>\n<input id="emailId" placeholder="you@x.com" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<label htmlFor="email">Email</label>\n<input id={email} placeholder="you@x.com" />\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<label htmlFor={id}>Email</label>\n<input id={id} placeholder="you@x.com" />\n'), []);
  // A brace-wrapped string literal is still a literal id.
  assert.deepStrictEqual(rulesFor('<label htmlFor={"email"}>Email</label>\n<input id="email" placeholder="you@x.com" />\n'), []);
  assert.deepStrictEqual(rulesFor('<label htmlFor="email">Email</label>\n<input id={"email"} placeholder="you@x.com" />\n'), []);
  assert.deepStrictEqual(rulesFor('<Label>Email <Input placeholder="you@example.com" /></Label>\n'), []);
  assert.deepStrictEqual(rulesFor('<Label htmlFor="name">Name</Label>\n<Input id="email" placeholder="Email" />\n'), ["placeholder-label"]);
  // HeroUI / Mantine inputs carry their own label prop.
  assert.deepStrictEqual(rulesFor('<Input label="Email" placeholder="you@example.com" />\n'), []);
  // "label=" inside another attribute's value is not a label prop.
  assert.deepStrictEqual(rulesFor('<Input placeholder="Filter by label=value" />\n'), ["placeholder-label"]);
  // A wrapping <Label> whose attributes hold a comparison still wraps the field.
  assert.deepStrictEqual(rulesFor('<Label className={count < 1 ? "empty" : "filled"}>Email <Input placeholder="Email" /></Label>\n'), []);
  assert.deepStrictEqual(rulesFor('<label className={count < 1 ? "empty" : "filled"}>Email <input placeholder="Email" /></label>\n'), []);
  assert.deepStrictEqual(rulesFor('<FormControl>\n  <FormLabel>Email</FormLabel>\n  <Input placeholder="you@example.com" />\n</FormControl>\n'), []);
  assert.deepStrictEqual(rulesFor('<Field.Root>\n  <Field.Label>Email</Field.Label>\n  <Input placeholder="you@example.com" />\n</Field.Root>\n'), []);
  assert.deepStrictEqual(rulesFor('<FormItem>\n  <FormControl>\n    <Input placeholder="Search" />\n  </FormControl>\n</FormItem>\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<FormControl>\n  <FormLabel>Email</FormLabel>\n  <Input placeholder="you@example.com" />\n  <input type="hidden" name="source" value="signup" />\n</FormControl>\n'), []);
  assert.deepStrictEqual(rulesFor('<FormControl>\n  <FormLabel>Email</FormLabel>\n  <Input placeholder="Email" />\n  <Input placeholder="Phone" />\n</FormControl>\n'), ["placeholder-label", "placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<FormControl>\n  <FormLabel>Email</FormLabel>\n  <FormControl>\n    <Input placeholder="Search" />\n  </FormControl>\n  <Input placeholder="you@example.com" />\n</FormControl>\n'), ["placeholder-label", "placeholder-label"]);
  // Other components whose names start the same way are not inputs.
  assert.deepStrictEqual(rulesFor('<InputGroup placeholder="Email" />\n<InputOTP placeholder="000000" />\n'), []);
});

test("placeholder-label accepts Angular Material mat-label inside mat-form-field (issue #563)", () => {
  const rulesFor = (src) => scanSource(src, "login.component.html", { kind: "web" }).map((f) => f.rule);
  // The issue's repro: mat-label is the real label; placeholder is only a hint.
  assert.deepStrictEqual(rulesFor('<mat-form-field>\n  <mat-label>Email</mat-label>\n  <input matInput placeholder="you@example.com" formControlName="email">\n</mat-form-field>\n'), []);
  assert.deepStrictEqual(rulesFor('<mat-form-field>\n  <mat-label>Notes</mat-label>\n  <textarea matInput placeholder="Optional details"></textarea>\n</mat-form-field>\n'), []);
  // Near misses still report: no mat-label, or matInput outside any mat-form-field.
  assert.deepStrictEqual(rulesFor('<mat-form-field>\n  <input matInput placeholder="you@example.com" formControlName="email">\n</mat-form-field>\n'), ["placeholder-label"]);
  assert.deepStrictEqual(rulesFor('<input matInput placeholder="you@example.com" formControlName="email">\n'), ["placeholder-label"]);
  // Two placeholder fields in one mat-form-field: same rule as FormItem (only a single field counts).
  assert.deepStrictEqual(rulesFor('<mat-form-field>\n  <mat-label>Contact</mat-label>\n  <input matInput placeholder="Email">\n  <input matInput placeholder="Phone">\n</mat-form-field>\n'), ["placeholder-label", "placeholder-label"]);
});

test("placeholder-label accepts FieldLabel, FormLabel and InputLabel wrapping an input", () => {
  const rulesFor = (src) => scanSource(src, "Form.tsx", { kind: "web" }).filter((f) => f.rule === "placeholder-label").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<FormLabel>Email <Input placeholder="you@example.com" /></FormLabel>\n'), []);
  assert.deepStrictEqual(rulesFor('<FieldLabel>Email <Input placeholder="you@example.com" /></FieldLabel>\n'), []);
  assert.deepStrictEqual(rulesFor('<InputLabel>Email <Input placeholder="you@example.com" /></InputLabel>\n'), []);
  assert.deepStrictEqual(rulesFor('<FormLabel>Email</FormLabel>\n<Input placeholder="you@example.com" />\n'), ["placeholder-label"]);
});

test("placeholder-label accepts a wrapper that draws the label and names the input's id", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "placeholder-label").map((f) => f.line);
  assert.deepStrictEqual(lines('<SettingField label={$i18n.t("Public key")} forId="public-key">\n  <textarea id="public-key" placeholder="Paste the key"></textarea>\n</SettingField>\n', "Key.svelte"), []);
  assert.deepStrictEqual(lines('<FormRow label="Email" htmlFor="email" />\n<input id="email" placeholder="you@example.com" />\n', "Signup.tsx"), []);
  // no label, an empty label, or another id still reports
  assert.deepStrictEqual(lines('<SettingField forId="public-key">\n  <textarea id="public-key" placeholder="Paste the key"></textarea>\n</SettingField>\n', "Key.svelte"), [2]);
  assert.deepStrictEqual(lines('<FormRow label="" htmlFor="email" />\n<input id="email" placeholder="you@example.com" />\n', "Signup.tsx"), [2]);
  assert.deepStrictEqual(lines('<FormRow label="Email" htmlFor="email" />\n<input id="name" placeholder="Your name" />\n', "Signup.tsx"), [2]);
  assert.deepStrictEqual(lines('<FormRow label="Email" title="htmlFor=email" />\n<input id="email" placeholder="you@example.com" />\n', "Signup.tsx"), [2]);
  const vue = (wrapper) => `<template>\n  ${wrapper}\n    <input id="email" placeholder="you@example.com" />\n  </setting-field>\n</template>\n`;
  assert.deepStrictEqual(lines(vue('<setting-field label="Email" for="email">'), "Form.vue"), []);
  assert.deepStrictEqual(lines(vue('<setting-field label="Email" for="name">'), "Form.vue"), [3]);
  assert.deepStrictEqual(lines(vue('<setting-field label="Email" :for="email">'), "Form.vue"), [3]);
});

test("placeholder-label reads Angular [placeholder] and [attr.placeholder] bindings (issue #710)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "placeholder-label").map((f) => f.line);
  const bound = [
    '<input type="email" [placeholder]="emailHint" />',
    '<textarea [attr.placeholder]="messageHint"></textarea>',
    '<input type="email" [placeholder]="emailHint" [attr.aria-label]="emailLabel" />',
    '<tpl><input type="email" [placeholder]="emailHint" /></tpl>',
  ].join("\n");
  assert.deepStrictEqual(lines(bound, "login.component.html"), [1, 2, 4]);
  assert.deepStrictEqual(lines('<ng-template><input [placeholder]="hint" aria-label="Email" /></ng-template>', "login.component.ts"), []);
  const quiet = [
    '<input type="email" data-placeholder="Email" />',
    '<input type="email" [placeholder]="hint" title="Keep [placeholder]= out of a tooltip" aria-label="Email" />',
    '<input type="hidden" [placeholder]="hint" />',
    '<input type="submit" [placeholder]="hint" />',
    '<mat-form-field><mat-label>Email</mat-label><input [attr.placeholder]="hint" /></mat-form-field>',
    '<input class="date-input" [id]="inputId()" [placeholder]="placeholder()" />',
    '<input [attr.id]="fieldId" [placeholder]="hint" />',
  ].join("\n");
  assert.deepStrictEqual(lines(quiet, "profile.component.html"), []);
  assert.deepStrictEqual(lines('<input id="email" [placeholder]="hint" />\n<input [placeholder]="hint" data-[id]="x" />', "login.component.html"), [1, 2]);
});

test("placeholder-label accepts Angular ARIA label bindings (issue #638)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "placeholder-label").map((f) => f.line);
  const angular = [
    '<input type="search" placeholder="Search orders" [attr.aria-label]="searchLabel" />',
    '<textarea placeholder="Message" [attr.aria-labelledby] = "headingId"></textarea>',
    '<input placeholder="Search" aria-label="Search orders" />',
    '<textarea placeholder="Message" aria-labelledby="heading"></textarea>',
    '<input placeholder="Search" [attr.aria-describedby]="hintId" />',
    '<input placeholder="Search" data-aria-label="Search orders" />',
    '<input placeholder="Search" data-example=" [attr.aria-label]=fake " />',
  ].join("\n");
  assert.deepStrictEqual(lines(angular, "search.component.html"), [5, 6, 7]);
  assert.deepStrictEqual(lines('<template><input placeholder="Search" :aria-label="searchLabel" /></template>', "Search.vue"), []);
  const jsx = [
    "<input placeholder={`it's`} aria-label={searchLabel} title='Search' />",
    "<input placeholder='Search' title={` [attr.aria-label]=fake `} />",
  ].join("\n");
  assert.deepStrictEqual(lines(jsx, "Search.tsx"), [2]);
});

test("unverified-claim allows one adjective between the number and the noun", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<p>Join 10,000+ customers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Join 10,000+ happy customers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Trusted by 5,000 growing teams</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Join 10,000 growing businesses</p>\n"), ["unverified-claim"]);
  // A time phrase is not a social-proof claim.
  assert.deepStrictEqual(rulesFor("<p>Join 10 minutes early</p>\n"), []);
});

test("unverified-claim reads download and install counts (issue #1189)", () => {
  const rules = (s) => scanSource(s, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "unverified-claim").map((f) => f.rule + ":" + f.line);
  assert.deepStrictEqual(rules("<p>1M+ downloads</p>\n"), ["unverified-claim:1"]);
  assert.deepStrictEqual(rules("<p>Over 500K installs</p>\n"), ["unverified-claim:1"]);
  assert.deepStrictEqual(rules("<p>10,000+ downloads on the App Store</p>\n"), ["unverified-claim:1"]);
  assert.deepStrictEqual(rules("<p>1M+ users</p>\n"), ["unverified-claim:1"]);
  // A plan limit is not a claim.
  assert.deepStrictEqual(rules("<p>Up to 10 downloads per day</p>\n"), []);
  assert.deepStrictEqual(rules("<p>Up to 10K downloads per month</p>\n"), []);
});

test("unverified-claim reads a count with a plus, k, K or M and no lead-in (issue #716)", () => {
  const rulesFor = (src) => scanSource(src, "Hero.tsx").map((f) => f.rule);
  // Issue #716 repro: the count stands alone under a logo wall or in a stat strip.
  assert.deepStrictEqual(rulesFor("<p>10,000+ happy customers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Over 2M+ users worldwide</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<span>50K+ developers</span>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Over 500+ teams</p>\n"), ["unverified-claim"]);
  // A lead-in is reported once, not twice.
  assert.deepStrictEqual(rulesFor("<p>Join 10,000+ happy customers</p>\n"), ["unverified-claim"]);
  // Near misses: a plain count, a plan limit, and a count with no audience word.
  assert.deepStrictEqual(rulesFor("<p>10,000+ commits</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>12 customers</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>3 users online</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Up to 10k users</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Up to 50+ members per workspace</p>\n"), []);
  // A download count is a claim since #1189.
  assert.deepStrictEqual(rulesFor("<p>10,000+ downloads</p>\n"), ["unverified-claim"]);
  // A quantifier with no noun after it is the same supplied social proof.
  assert.deepStrictEqual(rulesFor("<p>Trusted by thousands</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Loved by millions</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Used by hundreds</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Our teams ship weekly</p>\n"), []);

});

test("unverified-claim flags social proof without a number (issue #402)", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // The issue's repro: all four lines are social proof with no number to check.
  assert.deepStrictEqual(rulesFor("<p>Trusted by the world's best teams</p>\n"), ["unverified-claim"]);
  // The curly apostrophe form flags too.
  assert.deepStrictEqual(rulesFor("<p>Trusted by the world’s best teams</p>\n"), ["unverified-claim"]);
  // The backslash-escaped apostrophe form (single-quoted JS string) flags too.
  assert.deepStrictEqual(rulesFor("<p>Trusted by the world\\'s best teams</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Join thousands of happy customers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Used by teams at Google, Meta and Stripe</p>\n"), ["unverified-claim"]);
  // A lowercase organization name counts too ("at npm").
  assert.deepStrictEqual(rulesFor("<p>Used by teams at npm</p>\n"), ["unverified-claim"]);
  // So does the name wrapping onto the next line.
  assert.deepStrictEqual(rulesFor("<p>Used by teams\nat Google</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Loved by developers everywhere</p>\n"), ["unverified-claim"]);
  // But "teams at" followed by ordinary usage, not an organization, stays quiet.
  assert.deepStrictEqual(rulesFor("<p>Used by teams at the start of each sprint</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Used by teams at the same time</p>\n"), []);
  // A bare audience word is ordinary prose, not a claim.
  assert.deepStrictEqual(rulesFor("<p>Used by teams to configure X</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>This setting is used by developers who self-host.</p>\n"), []);
  // But a phrase with no audience word after it, or a different "join", stays quiet.
  assert.deepStrictEqual(rulesFor("<p>Used by the build step</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Trusted by default</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Join the waitlist</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Join our Discord</p>\n"), []);
  // An audience word that is only the prefix of a longer word stays quiet.
  assert.deepStrictEqual(rulesFor("<p>Trusted by the world's best userspace</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Trusted by 10,000 userspace</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Join thousands of userspace</p>\n"), []);
});

test("unverified-claim flags invented star ratings, not ratings built from data", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // The issue's repro (#403): all three lines are hard-coded ratings.
  assert.deepStrictEqual(rulesFor("<p>Rated 4.9/5 by our users</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>4.9 out of 5 stars</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>★★★★★</p>\n"), ["unverified-claim"]);
  // A rating built from data stays quiet: only a hard-coded number counts.
  assert.deepStrictEqual(rulesFor("<p>{rating}/5</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>{product.stars} out of 5</p>\n"), []);
  // A star-rating input and a single star favorite toggle stay quiet.
  assert.deepStrictEqual(rulesFor("<StarRating value={rating} />\n"), []);
  assert.deepStrictEqual(rulesFor("<button aria-label=\"Favorite\">★</button>\n"), []);
});

test("unverified-claim skips rating inputs and star templates, flags more rating forms", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // A star run inside a rating input control stays quiet: the stars are
  // the input, not a claim (#403).
  assert.deepStrictEqual(rulesFor("<button onClick={() => setRating(4)}>★★★★</button>\n"), []);
  assert.deepStrictEqual(rulesFor("<button onClick={() => setRating(5)}>★★★★★</button>\n"), []);
  assert.deepStrictEqual(rulesFor("<button onClick={() => setHoverRating(4)}>★★★★</button>\n"), []);
  // The input may wrap the stars in an inner element.
  assert.deepStrictEqual(rulesFor("<button onClick={() => setRating(4)}><span>★★★★</span></button>\n"), []);
  // A "rate this" label marks the control even without a rating handler.
  assert.deepStrictEqual(rulesFor("<button aria-label=\"Rate this product\" onClick={() => submit(4)}>★★★★</button>\n"), []);
  // But a plain display of literal stars is still a claim, even on a button.
  assert.deepStrictEqual(rulesFor("<button onClick={handleSubmit}>★★★★</button>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<div className=\"stars\">★★★★★</div>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<div className=\"rating-stars\">★★★★★</div>\n"), ["unverified-claim"]);
  // A variation selector after each star still counts as a star.
  assert.deepStrictEqual(rulesFor("<p>⭐️⭐️⭐️⭐️⭐️</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>⭐️⭐️⭐️⭐️</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>⭐️⭐️⭐️</p>\n"), []);
  // Integer numerators and more than one decimal digit count too.
  assert.deepStrictEqual(rulesFor("<p>4 out of 5 stars</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Rated 4/5 by our users</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Rated 4.95/5 by our users</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>4.95 out of 5 stars</p>\n"), ["unverified-claim"]);
  // A star string sliced or indexed by the rating renders a data-driven
  // rating, so it is not a claim.
  assert.deepStrictEqual(rulesFor("const STARS = \"★★★★★\";\n<p>{STARS.slice(0, rating)}</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>{\"★★★★★\".slice(0, rating)}</p>\n"), []);
  assert.deepStrictEqual(rulesFor("const LABELS = [\"★\", \"★★\", \"★★★\", \"★★★★\", \"★★★★★\"];\n<p>{LABELS[rating]}</p>\n"), []);
  // But stars displayed directly still flag, even from a constant, and a
  // constant slice still shows a fixed number of stars.
  assert.deepStrictEqual(rulesFor("const STARS = \"★★★★★\";\n<p>{STARS}</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("const STARS = \"★★★★★\";\n<p>{STARS.slice(0, 3)}</p>\n"), ["unverified-claim"]);
});

test("unverified-claim skips star labels of rating filter options", () => {
  const rulesFor = (src) => scanSource(src, "a.svelte").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<script>\n  const options = [\n    { value: 5, label: '★★★★★' },\n    { value: 4, label: '★★★★' },\n  ];\n</script>\n"), []);
  assert.deepStrictEqual(rulesFor('<script>\n  const options = [{ label: "★★★★★", rating: 5 }];\n</script>\n'), []);
  // a count that does not match, extra copy, or no value still reads as a claim
  assert.deepStrictEqual(rulesFor("<script>\n  const options = [{ value: 3, label: '★★★★★' }];\n</script>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<script>\n  const quote = { value: 5, label: 'Loved it ★★★★★' };\n</script>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<script>\n  const quote = { name: 'Ana', label: '★★★★★' };\n</script>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<script>\n  const quote = { value: 5, label: '★★★★★ Loved it' };\n</script>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<script>\n  const quote = { rating: 5, review: '★★★★★' };\n</script>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<script>\n  const quote = { label: '★★★★★', value: 5 - 1 };\n</script>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<script>\n  const options = [{ value: 3, label: '★★★★★', rating: 5 }];\n</script>\n"), []);
});

test("unverified-claim flags more audience nouns and × in speed claims (issue #498)", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // The issue's repro: the same invented social proof with other nouns.
  assert.deepStrictEqual(rulesFor("<p>Trusted by 10k+ engineers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Used by 3,000 startups</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Trusted by 500+ organizations</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Join 2,000+ founders</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>10× faster builds</p>\n"), ["unverified-claim"]);
  // The nouns on their own, and a bare multiplication, are not claims.
  assert.deepStrictEqual(rulesFor("<p>Our engineers will reply within a day</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Scale: 2×</p>\n"), []);
  // A noun that only starts a longer word is not an audience.
  assert.deepStrictEqual(rulesFor("<p>Join 10 membership workshops</p>\n"), []);
});

test("unverified-claim reads subscribers, readers and clients as an audience (issue #1105)", () => {
  const rulesFor = (src) => scanSource(src, "Newsletter.tsx", { kind: "web" }).map((f) => f.rule);
  // The issue's repro: newsletter and agency social proof.
  assert.deepStrictEqual(rulesFor("<p>Join 10,000+ subscribers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Join 25,000 readers every Friday</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Trusted by 500+ clients</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>50K+ subscribers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>Loved by 3,000 readers</p>\n"), ["unverified-claim"]);
  assert.deepStrictEqual(rulesFor("<p>1,200+ clients</p>\n"), ["unverified-claim"]);
  // The words on their own are not claims.
  assert.deepStrictEqual(rulesFor("<p>Manage your subscribers</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Our readers write in</p>\n"), []);
});

test("unverified-claim flags a speed claim written as \"3 times faster\" (issue #823)", () => {
  const lines = (src) =>
    scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "unverified-claim").map((f) => f.line);

  for (const src of [
    "<p>Builds run 3 times faster</p>\n",
    "<p>Builds run 2.5x faster</p>\n",
    "<p>1.5 times cheaper than the big clouds</p>\n",
    "<p>10 times cheaper than the big clouds</p>\n",
    "<p>Teams are 2 times more productive</p>\n",
    "<p>5 times better accuracy out of the box</p>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }
  // Counting how often something happens is not a claim.
  for (const src of [
    "<p>Runs 3 times a day</p>\n",
    "<p>Retried 3 times</p>\n",
    "<p>3 times</p>\n",
    "<p>Retried 3 times. Faster builds are next.</p>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("unverified-claim flags speed and quality claims written as a percent (issue #753)", () => {
  const lines = (src) =>
    scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "unverified-claim").map((f) => f.line);

  for (const src of [
    "<p>Builds are 40% faster than before</p>\n",
    "<p>Up to 70% cheaper than the big clouds</p>\n",
    "<p>Teams are 50% more productive in their first month</p>\n",
    "<p>12.5% better accuracy out of the box</p>\n",
    "<p>Runs 40 % faster on cold start</p>\n",
    "<p>Up to 0.5% faster response times</p>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }

  for (const src of [
    "<p>Get 50% off this week</p>\n",
    "<p>20% of users enabled dark mode</p>\n",
    "<p>100% free and open source</p>\n",
    "<p>Battery at 40%</p>\n",
    "<p>0% faster</p>\n",
    "<p>-40% faster</p>\n",
    "<p>-0.5% faster</p>\n",
    "<p>Up to -40% cheaper</p>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("unverified-claim flags a percent range before a speed or quality claim (issue #778)", () => {
  const lines = (src) =>
    scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "unverified-claim").map((f) => f.line);

  for (const src of [
    "<p>Builds are 5-40% faster than before</p>\n",
    "<p>10 - 20% cheaper than the big clouds</p>\n",
    "<p>Up to 5-40% faster</p>\n",
    "<p>1.5-3% better accuracy</p>\n",
    "<p>.5-1% faster</p>\n",
    "<p>Teams are 10-25% more productive</p>\n",
    "<p>Builds are 5–40% faster than before</p>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }

  for (const src of [
    "<p>-40% faster</p>\n",
    "<p>-0.5% faster</p>\n",
    "<p>Up to -40% cheaper</p>\n",
    "<p>0% faster</p>\n",
    "<p>50% off</p>\n",
    "<p>Get 10-20% off this week</p>\n",
    "<p>v1.2-3% faster</p>\n",
    "<p>5-40 faster builds</p>\n",
    "<p>Latency went from 5\n-40% faster is not what we saw</p>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("the installer --help flag prints usage and installs nothing", () => {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-home-"));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-cwd-"));
  try {
    const run = spawnSync(process.execPath, [path.join(__dirname, "..", "cli", "install.js"), "--help"], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      cwd,
      encoding: "utf8",
    });
    assert.strictEqual(run.status, 0);
    assert.match(run.stdout, /Usage:/);
    assert.match(run.stdout, /--agent codex,cursor/);
    assert.match(run.stdout, /--project/);
    assert.deepStrictEqual(fs.readdirSync(home), []);
    assert.deepStrictEqual(fs.readdirSync(cwd), []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test("--version prints the package version from the installer and from the detector, and the usage texts list it", () => {
  const os = require("os");
  const { spawnSync } = require("child_process");
  const version = require("../package.json").version;
  const cli = path.join(__dirname, "..", "cli", "install.js");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-home-"));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-cwd-"));
  try {
    const env = { ...process.env, HOME: home, USERPROFILE: home };
    for (const argv of [["--version"], ["-v"], ["detect", "--version"]]) {
      const run = spawnSync(process.execPath, [cli, ...argv], { env, cwd, encoding: "utf8" });
      assert.strictEqual(run.status, 0, argv.join(" "));
      assert.strictEqual(run.stdout, version + "\n", argv.join(" "));
    }
    assert.match(spawnSync(process.execPath, [cli, "--help"], { env, cwd, encoding: "utf8" }).stdout, /--version/);
    assert.match(spawnSync(process.execPath, [cli, "detect", "--help"], { env, cwd, encoding: "utf8" }).stdout, /--version/);
    assert.deepStrictEqual(fs.readdirSync(home), []);
    assert.deepStrictEqual(fs.readdirSync(cwd), []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test("detect -v prints the version like --version, the usage lists it, and an unknown short option still fails (issue #478)", () => {
  const { spawnSync } = require("child_process");
  const version = require("../package.json").version;
  const detect = path.join(__dirname, "..", "skills", "unslop-anything", "scripts", "detect.js");
  const run = (...argv) => spawnSync(process.execPath, [detect, ...argv], { encoding: "utf8" });
  for (const flag of ["-v", "--version"]) {
    const result = run(flag);
    assert.strictEqual(result.status, 0, flag);
    assert.strictEqual(result.stdout, version + "\n", flag);
    assert.strictEqual(result.stderr, "", flag);
  }
  assert.match(run("--help").stdout, /\[-v \| --version\]/);
  // Quiet case: an unknown short option is still rejected.
  const unknown = run("-x");
  assert.strictEqual(unknown.status, 1);
  assert.match(unknown.stderr, /^Unknown option -x\n/);
  const value = run("--fail-on", "-v", __dirname);
  assert.strictEqual(value.status, 1);
  assert.match(value.stderr, /Unknown severity: -v\./);
});

test("the installer rejects an unknown agent before it copies anything", () => {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-home-"));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-cwd-"));
  try {
    const run = spawnSync(process.execPath, [path.join(__dirname, "..", "cli", "install.js"), "--agent", "nope"], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      cwd,
      encoding: "utf8",
    });
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /Unknown agent: nope/);
    assert.match(run.stderr, /Choose from claude, codex, cursor, opencode, gemini, copilot/);
    assert.deepStrictEqual(fs.readdirSync(home), []);
    assert.deepStrictEqual(fs.readdirSync(cwd), []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test("the installer rejects a mistyped command before it copies anything", () => {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-home-"));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-cwd-"));
  try {
    const run = spawnSync(process.execPath, [path.join(__dirname, "..", "cli", "install.js"), "detct", "src/"], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      cwd,
      encoding: "utf8",
    });
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /Unknown command detct/);
    assert.deepStrictEqual(fs.readdirSync(home), []);
    assert.deepStrictEqual(fs.readdirSync(cwd), []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test("the installer installs --agent codex,cursor once into the shared .agents folder", () => {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-home-"));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-cwd-"));
  try {
    const run = spawnSync(process.execPath, [path.join(__dirname, "..", "cli", "install.js"), "--agent", "codex,cursor"], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      cwd,
      encoding: "utf8",
    });
    assert.strictEqual(run.status, 0);
    const dest = path.join(home, ".agents", "skills", "unslop-anything");
    assert.ok(fs.existsSync(path.join(dest, "SKILL.md")));
    assert.strictEqual(
      fs.readFileSync(path.join(dest, "SKILL.md"), "utf8"),
      fs.readFileSync(path.join(__dirname, "..", "skills", "unslop-anything", "SKILL.md"), "utf8")
    );
    // One shared destination, not one install per agent.
    assert.strictEqual((run.stdout.match(/installed to/g) || []).length, 1);
    assert.match(run.stdout, /Codex, Cursor/);
    assert.ok(run.stdout.includes(dest));
    // No per-agent folders were created.
    assert.ok(!fs.existsSync(path.join(home, ".codex")));
    assert.ok(!fs.existsSync(path.join(home, ".cursor")));
    assert.deepStrictEqual(fs.readdirSync(cwd), []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test("the installer --project --agent gemini installs into the current folder", () => {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-home-"));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-cwd-"));
  try {
    const run = spawnSync(process.execPath, [path.join(__dirname, "..", "cli", "install.js"), "--project", "--agent", "gemini"], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      cwd,
      encoding: "utf8",
    });
    assert.strictEqual(run.status, 0);
    const dest = path.join(cwd, ".gemini", "skills", "unslop-anything");
    assert.ok(fs.existsSync(path.join(dest, "SKILL.md")));
    assert.strictEqual(
      fs.readFileSync(path.join(dest, "SKILL.md"), "utf8"),
      fs.readFileSync(path.join(__dirname, "..", "skills", "unslop-anything", "SKILL.md"), "utf8")
    );
    assert.ok(run.stdout.includes(dest));
    // A project install touches the project, not the home folder.
    assert.deepStrictEqual(fs.readdirSync(home), []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test("the installer rejects an unknown flag before it copies anything", () => {
  const fs = require("fs");
  const os = require("os");
  const { spawnSync } = require("child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-home-"));
  try {
    const run = (...flags) =>
      spawnSync(process.execPath, [path.join(__dirname, "..", "cli", "install.js"), ...flags], {
        env: { ...process.env, HOME: home, USERPROFILE: home },
        encoding: "utf8",
      });
    const typo = run("--projet");
    assert.strictEqual(typo.status, 1);
    assert.match(typo.stderr, /Unknown option --projet/);
    assert.match(typo.stderr, /Usage:/);
    assert.deepStrictEqual(fs.readdirSync(home), []);
    const short = run("-x");
    assert.strictEqual(short.status, 1);
    assert.match(short.stderr, /Unknown option -x/);
    assert.strictEqual(run("--help").status, 0);
    assert.strictEqual(run("--agent", "nope").status, 1);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("glow-shadow catches Tailwind colored and arbitrary shadows while ignoring neutral shadows", () => {
  const flagged = [
    '<div className="shadow-2xl shadow-purple-500/50">x</div>',
    '<div className="shadow-[0_0_40px_rgba(124,58,237,0.5)]">x</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(flagged, "a.tsx").map((f) => f.rule), ["glow-shadow", "glow-shadow"]);

  for (const color of ["purple", "violet", "indigo", "pink", "fuchsia", "blue", "cyan", "teal"]) {
    assert.deepStrictEqual(
      scanSource(`<div className="shadow-${color}-500/40">x</div>`, "a.tsx").map((f) => f.rule),
      ["glow-shadow"],
    );
  }

  const neutral = [
    '<div className="shadow-lg">x</div>',
    '<div className="shadow-black/20">x</div>',
    '<div className="shadow-gray-900/10">x</div>',
    '<div className="shadow-[0_2px_8px_rgba(0,0,0,0.2)]">x</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(neutral, "a.tsx"), []);
  assert.deepStrictEqual(scanSource(":root { --card-box-shadow: 0 0 24px #3b82f6; --glow-text-shadow: 0 0 12px #3b82f6; }\n", "a.css"), []);
  assert.deepStrictEqual(scanSource('<div className="my-shadow-[0_0_40px_rgba(124,58,237,0.5)]">x</div>\n', "a.tsx"), []);
  assert.deepStrictEqual(scanSource(".a { filter: my-drop-shadow(0 0 12px #3b82f6); }\n", "a.css"), []);
});

test("glow-shadow reads a quoted boxShadow key in a style object", () => {
  const lines = (src) => scanSource(src, "A.tsx", { kind: "web" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  // The quoted key spells the same declaration, and the sibling rules already read it (#1547).
  assert.deepStrictEqual(lines('<div style={{ "boxShadow": "0 0 20px #8b5cf6" }}>x</div>\n'), [1]);
  assert.deepStrictEqual(lines("<div style={{ 'boxShadow': '0 0 20px #8b5cf6' }}>x</div>\n"), [1]);
  assert.deepStrictEqual(lines('<div style={{ "textShadow": "0 0 12px #a855f7" }}>x</div>\n'), [1]);
  assert.deepStrictEqual(lines("<div style={{ 'textShadow': '0 0 12px #a855f7' }}>x</div>\n"), [1]);
  assert.deepStrictEqual(lines('const styles = StyleSheet.create({ card: { "shadowColor": "#8b5cf6", shadowRadius: 20 } });\n'), [1]);
  assert.deepStrictEqual(lines("const styles = StyleSheet.create({ card: { 'shadowColor': '#8b5cf6', shadowRadius: 20 } });\n"), [1]);
  assert.deepStrictEqual(lines('const styles = StyleSheet.create({ text: { "textShadowColor": "#a855f7" } });\n'), [1]);
  // The bare key keeps working, and a neutral shadow stays quiet either way.
  assert.deepStrictEqual(lines('<div style={{ boxShadow: "0 0 20px #8b5cf6" }}>x</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div style={{ "boxShadow": "0 1px 2px rgba(0,0,0,0.1)" }}>x</div>\n'), []);
  assert.deepStrictEqual(lines("<div style={{ 'boxShadow': '0 1px 2px rgba(0,0,0,0.1)' }}>x</div>\n"), []);
  assert.deepStrictEqual(lines('const styles = StyleSheet.create({ card: { "shadowColor": "#000" } });\n'), []);
  assert.deepStrictEqual(lines('<div style={{ "boxShadow": "none" }}>x</div>\n'), []);
});

test("glow-shadow catches Tailwind sky shadows (issue #269)", () => {
  // Issue #269 repro:
  const repro = '<div className="rounded-xl shadow-lg shadow-sky-500/50">Pro</div>;\n';
  assert.deepStrictEqual(scanSource(repro, "Card.tsx").map((f) => [f.line, f.severity, f.rule]), [[1, "minor", "glow-shadow"]]);

  // Flagged forms: without opacity, hover variant
  assert.deepStrictEqual(scanSource('<div className="shadow-sky-400">x</div>\n', "Card.tsx").map((f) => f.rule), ["glow-shadow"]);
  assert.deepStrictEqual(scanSource('<div className="hover:shadow-sky-500">x</div>\n', "Card.tsx").map((f) => f.rule), ["glow-shadow"]);

  // Neutral shadows stay quiet
  assert.deepStrictEqual(scanSource('<div className="shadow-slate-500/20">x</div>\n', "Card.tsx"), []);
  assert.deepStrictEqual(scanSource('<div className="shadow-gray-900/10">x</div>\n', "Card.tsx"), []);
  assert.deepStrictEqual(scanSource('<div className="shadow-black/5">x</div>\n', "Card.tsx"), []);
});

test("glow-shadow catches every chromatic Tailwind shadow color (issue #708)", () => {
  const glow = (cls) => scanSource(`<div className="rounded-xl ${cls}">Pro</div>\n`, "Pricing.tsx").filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  for (const cls of ["shadow-lg shadow-emerald-500/50", "shadow-lg shadow-rose-500/40", "shadow-red-500", "shadow-orange-500", "shadow-amber-400", "shadow-yellow-300", "shadow-lime-500", "shadow-green-600", "shadow-emerald-500", "hover:shadow-rose-500/40"]) {
    assert.deepStrictEqual(glow(cls), [1], cls);
  }
  // Neutral palettes and a size alone stay quiet.
  for (const cls of ["shadow-black/10", "shadow-white/10", "shadow-gray-200", "shadow-slate-900/10", "shadow-zinc-950/20", "shadow-neutral-500", "shadow-stone-400", "shadow-lg"]) {
    assert.deepStrictEqual(glow(cls), [], cls);
  }
});

test("glow-shadow catches a shadow in shadcn's primary or destructive token", () => {
  const glow = (cls) => scanSource(`<Button className="${cls}">Get started</Button>\n`, "Hero.tsx").filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  for(const cls of ["shadow-lg shadow-primary/50", "shadow-xl shadow-primary/25", "shadow-primary", "shadow-md shadow-destructive/40", "hover:shadow-primary/40"]) {
    assert.deepStrictEqual(glow(cls), [1], cls);
  }

  for(const cls of ["shadow-primary-foreground", "shadow-muted/50", "shadow-border", "shadow-background/80", "text-primary"]) {
    assert.deepStrictEqual(glow(cls), [], cls);
  }
});

test("glow-shadow reads a shadow color after an arbitrary shadow property (issue #741)", () => {
  const glow = (cls) =>
    scanSource(`<div className="${cls}" />\n`, "Card.tsx", { kind: "web" })
      .filter((f) => f.rule === "glow-shadow")
      .map((f) => f.line);
  // The arbitrary property ends at its `]`, so the classes after it are still read.
  for (const cls of [
    "[box-shadow:inset_0_1px_0_#fff] shadow-xl shadow-violet-500/50",
    "[text-shadow:0_1px_0_#000] shadow-xl shadow-violet-500/50",
    "shadow-xl shadow-violet-500/50",
  ]) {
    assert.deepStrictEqual(glow(cls), [1], cls);
  }
  // A glow written as an arbitrary property itself still reports.
  assert.deepStrictEqual(glow("[box-shadow:0_0_40px_#a855f7]"), [1]);
  // Quiet: the arbitrary property alone, and neutral colors next to it.
  for (const cls of [
    "[box-shadow:0_1px_2px_rgba(0,0,0,0.1)]",
    "[box-shadow:inset_0_1px_0_#fff] shadow-xl",
    "[box-shadow:inset_0_1px_0_#fff] shadow-black/5",
    "[box-shadow:inset_0_1px_0_#fff] shadow-gray-200",
  ]) {
    assert.deepStrictEqual(glow(cls), [], cls);
  }
});

test("glow-shadow ignores custom classes that merely contain a Tailwind shadow color (issue #740)", () => {
  const glow = (cls) =>
    scanSource(`<div className="${cls}" />\n`, "Menu.tsx", { kind: "web" })
      .filter((f) => f.rule === "glow-shadow")
      .map((f) => f.line);

  for (const cls of [
    "shadow-red-500",
    "shadow-lg shadow-purple-500/40",
    "hover:shadow-rose-500/40",
    "dark:md:shadow-violet-500",
    "drop-shadow-lg drop-shadow-purple-500/50",
    "text-shadow-lg text-shadow-sky-300",
    "inset-shadow-sm inset-shadow-indigo-500",
  ]) {
    assert.deepStrictEqual(glow(cls), [1], cls);
  }

  for (const cls of [
    "dropdown-shadow-red-500",
    "card__inner-shadow-purple-500 p-4",
    "btn-shadow-blue-500/30",
    "shadow-red-500-token",
    "backdrop-shadow-red-500",
  ]) {
    assert.deepStrictEqual(glow(cls), [], cls);
  }
});

test("glow-shadow reads SwiftUI's .shadow(.drop(color: ...)) shape style (issue #1134)", () => {
  const lines = (src) => scanSource(src, "Badge.swift", { kind: "mobile" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  for (const src of [
    'Text("Pro").foregroundStyle(.white.shadow(.drop(color: .purple, radius: 10)))\n',
    'Circle().fill(.blue.shadow(.drop(color: .cyan.opacity(0.8), radius: 12)))\n',
    'Text("Pro").shadow(color: .purple, radius: 10)\n',
    'Circle().fill(.blue.shadow(.drop(\n  color: .cyan,\n  radius: 12)))\n',
  ]) assert.deepStrictEqual(lines(src), [1], src);
  // A neutral drop shadow, and a drop shadow with no color, stay quiet.
  for (const src of [
    'Circle().fill(.white.shadow(.drop(color: .black.opacity(0.2), radius: 4)))\n',
    'Circle().fill(.white.shadow(.drop(radius: 4)))\n',
    'Text("Pro").shadow(color: .black.opacity(0.2), radius: 4)\n',
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("glow-shadow catches a Compose Shadow(color = ...) on text and in dropShadow (issue #836)", () => {
  const flagged = (src) => scanSource(src, "HeroTitle.kt", { kind: "mobile" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  assert.deepStrictEqual(flagged('Text("Pro", style = TextStyle(shadow = Shadow(color = Color(0xFF7C3AED), blurRadius = 24f)))\n'), [1]);
  assert.deepStrictEqual(flagged('Text("Pro", style = TextStyle(shadow = Shadow(color = Color.Cyan, offset = Offset.Zero, blurRadius = 30f)))\n'), [1]);
  assert.deepStrictEqual(flagged("Box(Modifier.dropShadow(RoundedCornerShape(16.dp), Shadow(radius = 24.dp, color = Color(0xFF7C3AED))))\n"), [1]);

  // Neutral shadows stay quiet, and a color = inside a nested call does not count for the outer Shadow.
  for (const src of [
    'Text("Pro", style = TextStyle(shadow = Shadow(color = Color.Black.copy(alpha = 0.3f), offset = Offset(0f, 2f), blurRadius = 4f)))\n',
    "Box(Modifier.dropShadow(RoundedCornerShape(16.dp), Shadow(radius = 8.dp, color = Color(0x40000000))))\n",
    "Box(Modifier.dropShadow(RoundedCornerShape(16.dp), Shadow(radius = 8.dp)))\n",
    'Text("Pro", style = TextStyle(shadow = Shadow(offset = Offset(0f, 2f), blurRadius = paint(color = Color(0xFF7C3AED)))))\n',
  ]) assert.deepStrictEqual(flagged(src), [], src);
});

test("glow-shadow catches Android outlineSpotShadowColor and outlineAmbientShadowColor (issue #756)", () => {
  const xml = [
    '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">',
    "    <com.google.android.material.card.MaterialCardView",
    '        android:elevation="16dp"',
    '        android:outlineSpotShadowColor="#7C3AED"',
    '        android:outlineAmbientShadowColor="#7C3AED" />',
    "</LinearLayout>",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(xml, "res/layout/card_pro.xml", { kind: "mobile" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line),
    [4, 5],
  );
  assert.deepStrictEqual(
    scanSource('card.outlineSpotShadowColor = Color.parseColor("#7C3AED")\n', "ProCard.kt", { kind: "mobile" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line),
    [1],
  );
  assert.deepStrictEqual(
    scanSource("card.outlineAmbientShadowColor = Color.rgb(124, 58, 237)\n", "ProCard.kt", { kind: "mobile" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line),
    [1],
  );

  // Neutral / black / unresolved resource values stay quiet.
  for (const [src, file] of [
    ['<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"><View android:outlineSpotShadowColor="#33000000" /></LinearLayout>\n', "res/layout/a.xml"],
    ['<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"><View android:outlineSpotShadowColor="@android:color/black" /></LinearLayout>\n', "res/layout/a.xml"],
    ['<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"><View android:outlineAmbientShadowColor="@color/brand" /></LinearLayout>\n', "res/layout/a.xml"],
    ["card.outlineSpotShadowColor = Color.BLACK\n", "ProCard.kt"],
  ]) {
    assert.deepStrictEqual(scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "glow-shadow"), [], src);
  }
});

test("glow-shadow skips inset accent bars with no blur (#111)", () => {
  const bars = [
    ".line.highlighted {",
    "  box-shadow: inset 2px 0 0 rgb(226 86 15 / 0.6);",
    "}",
    ".tab.active {",
    "  box-shadow: inset 0 -2px 0 #e0763f;",
    "}",
    ".edge {",
    "  box-shadow: inset 0 1px #7c3aed;",
    "}",
  ].join("\n");
  assert.deepStrictEqual(scanSource(bars, "a.css"), []);
  assert.deepStrictEqual(scanSource('<div className="shadow-[inset_2px_0_0_#e0763f]">x</div>', "a.tsx"), []);

  const glows = [
    ".btn {",
    "  box-shadow: 0 0 24px rgb(224 118 63 / 0.7);",
    "}",
    ".ring {",
    "  box-shadow: inset 0 0 12px #7c3aed;",
    "}",
    ".mixed {",
    "  box-shadow: inset 2px 0 0 #e0763f, 0 0 30px #7c3aed;",
    "}",
  ].join("\n");
  assert.deepStrictEqual(scanSource(glows, "a.css").map((f) => [f.rule, f.line]), [
    ["glow-shadow", 2],
    ["glow-shadow", 5],
    ["glow-shadow", 8],
  ]);
  assert.deepStrictEqual(
    scanSource('<div className="shadow-[0_0_40px_#7c3aed]">x</div>', "a.tsx").map((f) => f.rule),
    ["glow-shadow"],
  );
});

test("glow-shadow flags a glow passed as a boxShadow or textShadow JSX prop (issue #1079)", () => {
  const lines = (src) => scanSource(src, "Pricing.tsx", { kind: "web" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  assert.deepStrictEqual(lines('<Button boxShadow="0 0 40px rgba(168, 85, 247, 0.6)">Upgrade</Button>\n'), [1]);
  assert.deepStrictEqual(lines('<Heading textShadow="0 0 12px #a855f7">Pro</Heading>\n'), [1]);
  assert.deepStrictEqual(lines("<Button boxShadow='0 0 40px rgba(168, 85, 247, 0.6)'>Upgrade</Button>\n"), [1]);
  assert.deepStrictEqual(lines('<Button boxShadow={"0 0 40px rgba(168, 85, 247, 0.6)"}>Upgrade</Button>\n'), [1]);
  assert.deepStrictEqual(lines('<Button\n  variant="solid"\n  boxShadow="0 4px 12px rgba(0, 0, 0, 0.1), 0 0 40px #a855f7"\n>Upgrade</Button>\n'), [3]);
  assert.deepStrictEqual(lines('<Button sx={{ boxShadow: "0 0 40px rgba(168, 85, 247, 0.6)" }}>Upgrade</Button>\n'), [1]);
  // A neutral shadow, a theme token and a comparison stay quiet.
  assert.deepStrictEqual(lines('<Button boxShadow="0 4px 12px rgba(0, 0, 0, 0.1)">Upgrade</Button>\n'), []);
  assert.deepStrictEqual(lines('<Button boxShadow="lg">Upgrade</Button>\n'), []);
  assert.deepStrictEqual(lines('<Heading textShadow={"1px 1px 2px #000"}>Pro</Heading>\n'), []);
  assert.deepStrictEqual(lines('const same = boxShadow === "0 0 40px rgba(168, 85, 247, 0.6)";\n'), []);
});

test("glow-shadow flags boxShadow and textShadow in JS style objects (#251)", () => {
  // Issue #251 repro: the flag lands on line 3, like the CSS box-shadow case.
  const hero = [
    "export function Hero() {",
    "  return (",
    '    <div style={{ boxShadow: "0 0 40px rgba(124, 58, 237, 0.6)" }}>',
    "      Pro",
    "    </div>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(scanSource(hero, "Hero.tsx").map((f) => [f.rule, f.line]), [["glow-shadow", 3]]);
  // textShadow, single quotes, backticks, and a later key in the same object.
  assert.deepStrictEqual(scanSource(`<div style={{ textShadow: '0 0 12px #7c3aed' }} />\n`, "a.tsx").map((f) => f.rule), ["glow-shadow"]);
  assert.deepStrictEqual(scanSource("<div style={{ boxShadow: `0 0 40px #7c3aed` }} />\n", "a.tsx").map((f) => f.rule), ["glow-shadow"]);
  assert.deepStrictEqual(
    scanSource(`<div style={{ boxShadow: "0 0 40px rgba(124, 58, 237, 0.6)", color: "blue" }} />\n`, "a.tsx").map((f) => f.rule),
    ["glow-shadow"],
  );
  assert.deepStrictEqual(scanSource("<div style={{ boxShadow: `0 0 ${blur}px #7c3aed` }} />\n", "a.tsx").map((f) => f.rule), ["glow-shadow"]);
  assert.deepStrictEqual(scanSource("const glow = {\n  boxShadow: `0 0 40px\n    #7c3aed`,\n};\n", "a.ts").map((f) => [f.rule, f.line]), [["glow-shadow", 2]]);
  // A neutral shadow stays quiet, and a later key is not read as part of it.
  assert.deepStrictEqual(scanSource(`<div style={{ boxShadow: "0 1px 2px rgba(0, 0, 0, 0.1)" }} />\n`, "a.tsx"), []);
  assert.deepStrictEqual(scanSource(`<div style={{ boxShadow: "0 1px 2px rgba(0, 0, 0, 0.1)", color: "#7c3aed" }} />\n`, "a.tsx").filter((f) => f.rule === "glow-shadow"), []);
});

test("glow-shadow flags a React Native boxShadow array of objects with a glow color and blur (#837)", () => {
  // Issue #837 repro: the flag lands on the boxShadow line, like the string form.
  const card = [
    "const styles = StyleSheet.create({",
    "  card: {",
    '    boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 24, color: "#7C3AED" }],',
    "  },",
    "});",
    "",
  ].join("\n");
  assert.deepStrictEqual(scanSource(card, "ProCard.tsx").map((f) => [f.rule, f.line]), [["glow-shadow", 3]]);
  assert.deepStrictEqual(
    scanSource(`<View style={{ boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 20, spreadDistance: 2, color: "rgba(124, 58, 237, 0.6)" }] }} />\n`, "a.tsx").map((f) => f.rule),
    ["glow-shadow"],
  );
  assert.deepStrictEqual(
    scanSource("const shadow = {\n  boxShadow: [\n    { offsetX: 0, offsetY: 0, blurRadius: 24, color: \"#7C3AED\" },\n  ],\n};\n", "a.ts").map((f) => [f.rule, f.line]),
    [["glow-shadow", 2]],
  );
  // Issue #1625: a quoted key reads like the bare key.
  for (const key of ['"boxShadow"', "'boxShadow'"]) {
    assert.deepStrictEqual(
      scanSource(`const s = { ${key}: [{ offsetX: 0, offsetY: 0, blurRadius: 24, color: "#8b5cf6" }] };\n`, "a.ts").map((f) => f.rule),
      ["glow-shadow"],
      key,
    );
    assert.deepStrictEqual(scanSource(`const s = { ${key}: [{ offsetX: 0, offsetY: 4, blurRadius: 12, color: "rgba(0, 0, 0, 0.1)" }] };\n`, "a.ts"), [], key);
    assert.deepStrictEqual(scanSource(`const s = { ${key}: [{ offsetX: 0, offsetY: 0, blurRadius: 0, color: "#8b5cf6" }] };\n`, "a.ts"), [], key);
  }
  // Quiet: a neutral color, no blur, and blurRadius 0 (a hard edge).
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, color: "rgba(0, 0, 0, 0.15)" }] };\n`, "a.ts"), []);
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ offsetX: 0, offsetY: 0, color: "#7C3AED" }] };\n`, "a.ts"), []);
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 0, color: "#7C3AED" }] };\n`, "a.ts"), []);
  // Only direct, complete values on each array entry count; nested objects are not shadows.
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ style: { blurRadius: 24, color: "#7C3AED" } }] };\n`, "a.ts"), []);
  // Expressions are not complete numeric or color literals.
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ color: "#7C3AED", blurRadius: 24 * 0 }] };\n`, "a.ts"), []);
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ color: "#7C3AED" || "black", blurRadius: 24 }] };\n`, "a.ts"), []);
  // Later own properties override nested spread values.
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ ...{ color: "#7C3AED", blurRadius: 24 }, color: "black", blurRadius: 0 }] };\n`, "a.ts"), []);
  // An unknown override remains unknown when it is carried through nested object spreads.
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ ...{ color: "#7C3AED", blurRadius: 24, ...props } }] };\n`, "a.ts"), []);
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ ...{ ...{ color: "#7C3AED", blurRadius: 24, ...props } } }] };\n`, "a.ts"), []);
  // Explicit values after an unknown spread still win.
  assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ ...{ ...props, color: "#7C3AED", blurRadius: 24 } }] };\n`, "a.ts").map((f) => f.rule), ["glow-shadow"]);
  // Complete positive JavaScript numeric literals include exponent and trailing-dot forms.
  for (const blur of ["1e1", "24.", "2.4E+1", ".5e1"]) {
    assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ color: "#7C3AED", blurRadius: ${blur} }] };\n`, "a.ts").map((f) => f.rule), ["glow-shadow"], blur);
  }
  for (const blur of ["0e10", "1e309", "24 * 0"]) {
    assert.deepStrictEqual(scanSource(`const s = { boxShadow: [{ color: "#7C3AED", blurRadius: ${blur} }] };\n`, "a.ts"), [], blur);
  }
});

test("hover-scale does not read a percent sign after a named scale step", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  // hover:scale-105% is not the named step; the class has to end after the number.
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-105%">a</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-105">a</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-x-105">a</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-105/50">a</div>\n'), ["hover-scale"]);
});

test("hover-scale flags Tailwind arbitrary scale values of 1.02 and above", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // The issue's example line, plus the group- prefix variant.
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-[1.03]">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="group-hover:scale-[1.02]">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-[1.25]">x</div>\n'), ["hover-scale"]);
  // At or below 1.01 the grow is too small to flag.
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-[1.01]">x</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-[0.98]">x</div>\n'), []);
  // The named steps still work, including Tailwind v3 important (!) after the variant.
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-105">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:!scale-105">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:!-translate-y-1">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="group-hover:!scale-110">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:!scale-100">x</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="hover:!-translate-y-0">x</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-x-105">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-y-[1.03]">x</div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div className="hover:scale-x-100">x</div>\n'), []);
});

test("hover-scale flags Tailwind translate-y lifts written in px and arbitrary values (issue #246)", () => {
  const lines = (src) => scanSource(src, "Feature.tsx").filter((f) => f.rule === "hover-scale").map((f) => f.line);
  const repro = [
    "export function Feature() {",
    "  return (",
    '    <div className="rounded-xl border p-6 transition hover:-translate-y-[2px]">',
    "      Fast",
    "    </div>",
    "  );",
    "}",
    "",
    'export const Lift = () => <div className="hover:-translate-y-px">Lift</div>;',
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [3, 9]);
  for (const cls of ["hover:-translate-y-px", "hover:-translate-y-[2px]", "hover:translate-y-[-2px]", "group-hover:-translate-y-px", "group-hover:-translate-y-[2px]", "group-hover:translate-y-[-2px]"]) {
    assert.deepStrictEqual(lines(`<div className="${cls}">x</div>\n`), [1], cls);
  }
  // Downward and sideways moves stay quiet, and the numeric step still works.
  for (const cls of ["hover:translate-y-px", "hover:translate-y-[2px]", "hover:-translate-x-1", "hover:-translate-x-[2px]"]) {
    assert.deepStrictEqual(lines(`<div className="${cls}">x</div>\n`), [], cls);
  }
  assert.deepStrictEqual(lines('<div className="hover:-translate-y-1">x</div>\n'), [1]);
});

test("hover-scale flags lifts on Tailwind named groups like group-hover/card: (issue #287)", () => {
  const lines = (src) => [...new Set(scanSource(src, "Cards.tsx").filter((f) => f.rule === "hover-scale").map((f) => f.line))];
  // Issue #287 repro:
  const repro = [
    "export const Plan = () => (",
    '  <div className="group/card rounded-xl border">',
    '    <div className="transition group-hover/card:scale-105 group-hover/card:-translate-y-1">Pro</div>',
    "  </div>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [3]);

  // Every lift the rule reads on group-hover:, with a plain and a dashed group name
  for (const group of ["card", "plan-item", "item_2"]) {
    for (const lift of ["scale-105", "scale-110", "scale-[1.03]", "-translate-y-1", "-translate-y-px", "-translate-y-[2px]", "translate-y-[-2px]"]) {
      const cls = `group-hover/${group}:${lift}`;
      assert.deepStrictEqual(lines(`<div className="${cls}">x</div>\n`), [1], cls);
    }
  }

  // Not a lift: quiet on a named group too
  for (const cls of ["group-hover/card:bg-gray-50", "group-hover/card:scale-100", "group-hover/card:scale-[1.01]", "group-hover/card:translate-y-px", "group-hover/card:-translate-x-1", "group/card"]) {
    assert.deepStrictEqual(lines(`<div className="${cls}">x</div>\n`), [], cls);
  }

  // The existing hover: and group-hover: forms keep working
  assert.deepStrictEqual(lines('<div className="hover:scale-105">x</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="group-hover:scale-105">x</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="group-hover:-translate-y-1">x</div>\n'), [1]);
});

test("hover-scale ignores hover:-translate-y-0, which moves by zero (issue #322)", () => {
  const lines = (src) => [...new Set(scanSource(src, "Card.tsx").filter((f) => f.rule === "hover-scale").map((f) => f.line))];
  // Issue #322 repro: a card that starts raised and settles on hover
  const repro = [
    "export const Card = () => (",
    '  <div className="-translate-y-1 transition hover:-translate-y-0">Plan</div>',
    ");",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), []);

  // Zero does not lift, on hover: or on any group-hover: form
  for (const cls of ["hover:-translate-y-0", "group-hover:-translate-y-0", "group-hover/card:-translate-y-0", "hover:-translate-y-0 shadow-sm"]) {
    assert.deepStrictEqual(lines(`<div className="${cls}">x</div>\n`), [], cls);
  }

  // Half steps and whole steps still lift
  for (const cls of ["hover:-translate-y-0.5", "group-hover:-translate-y-0.5", "group-hover/card:-translate-y-0.5", "hover:-translate-y-1", "hover:-translate-y-1.5", "hover:-translate-y-2", "hover:-translate-y-10", "hover:-translate-y-px", "hover:-translate-y-[2px]"]) {
    assert.deepStrictEqual(lines(`<div className="${cls}">x</div>\n`), [1], cls);
  }
});

test("hover-scale flags standalone CSS scale at 1.02 and above, not neutral, shrinking, or similarly named properties", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 1.02; }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 1.1 1; }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 2; }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 2.5; }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 1; }\n"), []);
  assert.deepStrictEqual(rulesFor(".button:hover { scale: 0.98; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { scaleX: 1.1; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { custom-scale: 1.1; }\n"), []);
});

test("hover-scale flags a CSS scale written as a percentage (issue #1157)", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 105%; }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: scale(105%); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: scale3d(110%, 110%, 1); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 100%; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { scale: 101%; }\n"), []);
  assert.deepStrictEqual(rulesFor(".button:hover { scale: 98%; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { custom-scale: 105%; }\n"), []);
  const jsxRules = (src) => scanSource(src, "Card.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(jsxRules('<div className="hover:scale-[105%]" />\n'), ["hover-scale"]);
  assert.deepStrictEqual(jsxRules('<div className="group-hover:scale-[110%]" />\n'), ["hover-scale"]);
  assert.deepStrictEqual(jsxRules('<div className="hover:scale-[100%]" />\n'), []);
  assert.deepStrictEqual(jsxRules('<div className="hover:scale-[101%]" />\n'), []);
  assert.deepStrictEqual(jsxRules('<div className="hover:scale-[98%]" />\n'), []);
});

test("hover-scale flags CSS transform translateY lift, but not zero or downward presses", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translateY(-4px); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translateY(-0.5rem); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translateY(0); }\n"), []);
  assert.deepStrictEqual(rulesFor(".button:hover { transform: translateY(1px); }\n"), []);
});

test("hover-scale flags translate() and translate3d() lifts, not zero, downward, or sideways moves", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  // Issue #194: the repro, a translate3d lift and a translate lift in two blocks.
  const repro = ".card {\n  transition: transform 0.2s ease;\n}\n.card:hover {\n  transform: translate3d(0, -4px, 0);\n}\n.tile:hover {\n  transform: translate(0, -6px);\n}\n";
  assert.deepStrictEqual(scanSource(repro, "card.css", { kind: "web" }).map((f) => [f.rule, f.line]), [["hover-scale", 4], ["hover-scale", 7]]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translate(-2px, -0.25rem); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translate(0, 0); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translate3d(0, 1px, 0); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translate(4px, 0); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translate(-4px); }\n"), []);
  // A math function in an argument is read whole: its comma or closing paren is not the y separator.
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translate(min(0px, -4px), 2px); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translate(calc(100% - 4px), -6px); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card { transform: translate(0, -6px); }\n"), []);
});

test("hover-scale flags scale() after another transform function and scale3d() (issue #232)", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  // Issue #232 repro: chained scale and scale3d in two hover blocks
  const repro = ".card:hover {\n  transform: rotate(-1deg) scale(1.05);\n}\n.tile:hover {\n  transform: scale3d(1.05, 1.05, 1);\n}\n";
  assert.deepStrictEqual(scanSource(repro, "card.css", { kind: "web" }).map((f) => [f.rule, f.line]), [["hover-scale", 1], ["hover-scale", 4]]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: rotate(-1deg) scale(1.05); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".tile:hover { transform: scale3d(1.05, 1.05, 1); }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: rotate(2deg) scale(0.98); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: translateX(2px) scale(1.01); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { transform: scale3d(1, 1, 1); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card { transform: scale(1.05); }\n"), []);
});

test("hover-scale flags a standalone translate lift, not zero, downward, x-only, or longer property names", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  // Issue #195: the repro.
  const repro = ".card {\n  transition: translate 0.2s ease;\n}\n.card:hover {\n  translate: 0 -4px;\n}\n";
  assert.deepStrictEqual(scanSource(repro, "card.css", { kind: "web" }).map((f) => [f.rule, f.line, f.severity]), [["hover-scale", 4, "minor"]]);
  assert.deepStrictEqual(rulesFor(".card:hover { translate: 2px -0.5rem; }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { translate: 0 0; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { translate: 0 2px; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { translate: 4px; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { --card-translate: 0 -4px; }\n"), []);
  // A math function is one component, so its inner minus is not a y value.
  assert.deepStrictEqual(rulesFor(".card:hover { translate: calc(100% - 4px); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover { translate: calc(100% + 4px) -6px; }\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover { translate: none; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card { translate: 0 -4px; }\n"), []);
});

test("hover-scale reads :hover in a selector list or before :not() (issue #581)", () => {
  const rulesFor = (src) => scanSource(src, "cards.css", { kind: "web" }).map((f) => f.rule);
  const lines = (src) => scanSource(src, "cards.css", { kind: "web" }).filter((f) => f.rule === "hover-scale").map((f) => f.line);
  // Issue #581: the repro.
  assert.deepStrictEqual(lines(".card:hover,\n.card:focus-within {\n  transform: translateY(-4px);\n}\n"), [1]);
  assert.deepStrictEqual(lines(".card:hover:not(.is-disabled) {\n  transform: scale(1.05);\n}\n"), [1]);
  assert.deepStrictEqual(lines(".card:hover {\n  transform: translateY(-4px);\n}\n"), [1]);
  // Further pseudo-classes on the same element, and the scale and translate properties.
  assert.deepStrictEqual(rulesFor(".card:hover:is(.is-active) {\n  transform: scale(1.05);\n}\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover:focus-visible {\n  transform: translateY(-4px);\n}\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover:not(.is-disabled) {\n  scale: 1.05;\n}\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover, .card:focus-within {\n  translate: 0 -4px;\n}\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover {\n  transform: scaleX(1.05);\n}\n"), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor(".card:hover {\n  transform: scaleY(1.05);\n}\n"), ["hover-scale"]);
  // :hover rules written in @apply (#1662).
  assert.deepStrictEqual(lines(".card:hover {\n  @apply scale-105 shadow-xl;\n}\n"), [1]);
  assert.deepStrictEqual(lines(".tile:hover {\n  @apply -translate-y-1;\n}\n"), [1]);
  assert.deepStrictEqual(lines(".card:hover,\n.card:focus-within {\n  @apply scale-[1.05];\n}\n"), [1]);
  assert.deepStrictEqual(lines(".card {\n  &:hover {\n    @apply scale-102;\n  }\n}\n"), [2]);
  assert.deepStrictEqual(rulesFor(".card:hover { @apply scale-100 scale-95 -translate-y-0 translate-y-1; }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover img { @apply scale-110; }\n"), []);
  // Near misses stay quiet: a descendant after :hover, a sub-threshold scale in a list, and a :not() guard with no lift.
  assert.deepStrictEqual(rulesFor(".card:hover img { transform: scale(1.1); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover, .card:focus-within { transform: scale(1.01); }\n"), []);
  assert.deepStrictEqual(rulesFor(".card:hover:not(.x) { color: red; }\n"), []);
  assert.deepStrictEqual(scanSource("<p>Use :hover, then</p>\n<style>.a { transform: translateY(-4px) }</style>\n", "Card.vue", { kind: "web" }).filter((f) => f.rule === "hover-scale"), []);
});

test("hover-scale flags Framer Motion whileHover scale and lift (issue #196)", () => {
  const rulesFor = (src, file = "Card.tsx") => scanSource(src, file).map((f) => f.rule);
  // Repro: Card.tsx
  const repro = [
    'import { motion } from "framer-motion";',
    "",
    "export function Card() {",
    '  return <motion.div whileHover={{ scale: 1.05 }}>Pro plan</motion.div>;',
    "}",
    "",
    "export function Tile() {",
    '  return <motion.div whileHover={{ y: -4 }}>Starter plan</motion.div>;',
    "}",
    "",
  ].join("\n");
  const findings = scanSource(repro, "Card.tsx");
  assert.deepStrictEqual(findings.map((f) => ({ rule: f.rule, line: f.line })), [
    { rule: "hover-scale", line: 4 },
    { rule: "hover-scale", line: 8 },
  ]);

  // scale 1.02 and above, and with other keys
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scale: 1.02 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ "scale": 1.05 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scaleX: 1.05 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scaleY: 1.05 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scale: 12 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scale: 150 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scale: 1 }}>x</motion.div>\n'), []);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scale: 1.05, opacity: 1 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ opacity: 1, scale: 1.05 }}>x</motion.div>\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ opacity: 1, y: -4 }}>x</motion.div>\n'), ["hover-scale"]);

  // Quiet cases: shrinking, non-motion props, other properties
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scale: 0.98 }}>x</motion.div>\n'), []);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ opacity: 0.8 }}>x</motion.div>\n'), []);
  assert.deepStrictEqual(rulesFor('<motion.div whileTap={{ scale: 1.05 }}>x</motion.div>\n'), []);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ scale: 1.01 }}>x</motion.div>\n'), []);
  assert.deepStrictEqual(rulesFor('<motion.div whileHover={{ y: 4 }}>x</motion.div>\n'), []);
});

test("hover-scale flags Motion whileHover translateY and quoted negative lengths (issue #654)", () => {
  const rulesFor = (src, file = "Card.tsx") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "hover-scale").map((f) => f.line);

  for (const src of [
    '<motion.div whileHover={{ translateY: -4 }}>Card</motion.div>\n',
    '<motion.div whileHover={{ translateY: -0.5 }}>Card</motion.div>\n',
    '<motion.div whileHover={{ translateY: "-4px" }}>Card</motion.div>\n',
    "<motion.div whileHover={{ translateY: '-0.25rem' }}>Card</motion.div>\n",
    '<motion.div whileHover={{ y: "-4px" }}>Card</motion.div>\n',
    "<motion.div whileHover={{ opacity: 1, y: '-0.25rem' }}>Card</motion.div>\n",
    '<motion.div whileHover={{ "translateY": "-4px" }}>Card</motion.div>\n',
    "<motion.div whileHover={{ 'y': -4 }}>Card</motion.div>\n",
  ]) {
    assert.deepStrictEqual(rulesFor(src), [1], src);
  }

  for (const src of [
    '<motion.div whileHover={{ translateY: 0 }}>Card</motion.div>\n',
    '<motion.div whileHover={{ translateY: -0 }}>Card</motion.div>\n',
    '<motion.div whileHover={{ y: "0px" }}>Card</motion.div>\n',
    '<motion.div whileHover={{ y: "-0px" }}>Card</motion.div>\n',
    '<motion.div whileHover={{ translateY: 4 }}>Card</motion.div>\n',
    '<motion.div whileHover={{ translateX: -4 }}>Card</motion.div>\n',
    '<motion.div initial={{ y: -4 }}>Card</motion.div>\n',
  ]) {
    assert.deepStrictEqual(rulesFor(src), [], src);
  }
});

test("hover-scale reads Motion for Vue's bound :whileHover (issue #1145)", () => {
  const lines = (src, file = "PlanCard.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "hover-scale").map((f) => f.line);
  const card = (attr, tag = "motion.div") => `<template>\n  <${tag} ${attr} class="card">Pro plan</${tag}>\n</template>\n`;
  // The issue's repro: grow or lift on hover, bound Vue style.
  assert.deepStrictEqual(lines(card(':whileHover="{ scale: 1.05 }"')), [2]);
  assert.deepStrictEqual(lines(card(':while-hover="{ y: -4 }"')), [2]);
  assert.deepStrictEqual(lines(card('v-bind:whileHover="{ translateY: -2, transition: { duration: 0.2 } }"')), [2]);
  assert.deepStrictEqual(lines(card(":whileHover='{ scale: 1.02 }'", "m.li")), [2]);
  // A press, a 1% grow, a drop, and the same text in another attribute stay quiet.
  assert.deepStrictEqual(lines(card(':whileHover="{ scale: 0.98 }"')), []);
  assert.deepStrictEqual(lines(card(':whileHover="{ scale: 1.01 }"')), []);
  assert.deepStrictEqual(lines(card(':whileHover="{ y: 4 }"')), []);
  assert.deepStrictEqual(lines(card('title=":whileHover={ scale: 1.05 }"')), []);
  // On a component that is not motion-v, the attribute is someone else's prop.
  assert.deepStrictEqual(lines(card(':whileHover="{ scale: 1.05 }"', "PlanTile")), []);
  // The JSX form still reports once.
  assert.deepStrictEqual(lines('<motion.div whileHover={{ scale: 1.05 }} className="card">Pro plan</motion.div>\n', "PlanCard.tsx"), [1]);
});

test("hover-scale reads Vue v-motion hovered scale and lift (issue #751)", () => {
  const linesFor = (src) =>
    scanSource(`<template>\n${src}\n</template>\n`, "Card.vue", { kind: "web" })
      .filter((f) => f.rule === "hover-scale").map((f) => f.line);

  for (const src of [
    '<div v-motion :hovered="{ scale: 1.05 }">Card</div>',
    '<div v-motion :hovered="{ scale: 1.02 }">Card</div>',
    '<div :hovered="{ opacity: 1, scale: 1.05 }" v-motion>Card</div>',
    '<div v-motion="card" v-bind:hovered="{ y: -6 }">Card</div>',
    "<div v-motion :hovered='{ translateY: -0.5 }'>Card</div>",
    `<div v-motion :hovered="{ translateY: '-4px' }">Card</div>`,
    `<div v-motion :hovered='{ "y": -4 }'>Card</div>`,
    '<div v-motion :hovered="{ transition: { duration: 150 }, scale: 1.05 }">Card</div>',
  ]) {
    assert.deepStrictEqual(linesFor(src), [2], src);
  }
  assert.deepStrictEqual(linesFor('<div v-motion\n  :hovered="{ scale: 1.05 }">Card</div>'), [3]);

  for (const src of [
    '<div v-motion :hovered="{ scale: 1 }">Card</div>',
    '<div v-motion :hovered="{ scale: 1.01 }">Card</div>',
    '<div v-motion :hovered="{ scale: 0.95 }">Card</div>',
    '<div v-motion :hovered="{ y: -0 }">Card</div>',
    `<div v-motion :hovered="{ y: '-0px' }">Card</div>`,
    '<div v-motion :hovered="{ translateY: 4 }">Card</div>',
    '<div v-motion :hovered="{ translateX: -4 }">Card</div>',
    '<div v-motion :tapped="{ scale: 0.95 }">Card</div>',
    '<div :hovered="{ scale: 1.05 }">Card</div>',
    '<div v-motion></div><div :hovered="{ scale: 1.05 }">Card</div>',
    '<div title="v-motion" :hovered="{ scale: 1.05 }">Card</div>',
    `<div v-motion title=':hovered="{ scale: 1.05 }"'>Card</div>`,
    '<div data-v-motion :hovered="{ scale: 1.05 }">Card</div>',
    '<div v-motion :hovered="{ transition: { y: -6 } }">Card</div>',
    `<div v-motion :hovered="{ label: 'scale: 1.05' }">Card</div>`,
    '<div v-motion :hovered="variant">Card</div>',
  ]) {
    assert.deepStrictEqual(linesFor(src), [], src);
  }
});

test("hover-scale uses the final Vue hovered property value (issue #751)", () => {
  const rulesFor = (object) =>
    scanSource(`<template><div v-motion :hovered="${object}">Card</div></template>`, "Card.vue", { kind: "web" })
      .filter((f) => f.rule === "hover-scale").map((f) => f.rule);
  for (const object of [
    "{ scale: 1.05, scale: 1 }",
    "{ scale: 1.05, 'scale': 1 }",
    "{ y: -4, y: 0 }",
    "{ translateY: -4, translateY: 4 }",
    "{ scale: 1.05, scale: dynamicScale }",
  ]) assert.deepStrictEqual(rulesFor(object), [], object);
  for (const object of [
    "{ scale: 1, scale: 1.05 }",
    "{ y: 0, y: -4 }",
    "{ scale: 1.05, scale: 1, y: -4 }",
    "{ scale: 1.05, y: -4, y: 0 }",
    "{ y: -4, y: 0, translateY: -2 }",
  ]) assert.deepStrictEqual(rulesFor(object), ["hover-scale"], object);
});

test("hover-scale reads complete Vue hovered decimal and exponent literals (issue #751)", () => {
  const rulesFor = (object) =>
    scanSource(`<template><div v-motion :hovered="${object}">Card</div></template>`, "Card.vue", { kind: "web" })
      .filter((f) => f.rule === "hover-scale").map((f) => f.rule);
  for (const object of [
    "{ scale: 1.05e0 }",
    "{ scale: 2. }",
    "{ scale: 102e-2 }",
    "{ scale: 1.02E+0 }",
    "{ y: -4e0 }",
    "{ y: -2. }",
    "{ translateY: -.5e1 }",
    "{ translateY: '-1e-2px' }",
    "{ y: '-2.px' }",
  ]) assert.deepStrictEqual(rulesFor(object), ["hover-scale"], object);
  for (const object of [
    "{ scale: 1.01e0 }",
    "{ scale: 1.05 * 0 }",
    "{ scale: 2. + 0 }",
    "{ scale: 1.05e }",
    "{ y: -4e0 * 0 }",
    "{ y: -0e2 }",
    "{ y: -0. }",
    "{ y: 4e0 }",
    "{ translateY: '-0e2px' }",
  ]) assert.deepStrictEqual(rulesFor(object), [], object);
});

test("hover-scale reads Chakra UI and Panda CSS _hover transforms (issue #782)", () => {
  const lines = (src) =>
    scanSource(src, "PlanCard.tsx", { kind: "web" }).filter((f) => f.rule === "hover-scale").map((f) => f.line);

  // Repro: PlanCard.tsx, the transform beside another key in the same object.
  const repro = [
    "export function PlanCard({ children }) {",
    "  return (",
    '    <Box p={6} transition="transform 0.2s" _hover={{ transform: "scale(1.05)", shadow: "lg" }}>',
    "      {children}",
    "    </Box>",
    "  );",
    "}",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [3]);
  assert.deepStrictEqual(lines('<Card _hover={{ transform: "translateY(-4px)" }} />\n'), [1]);
  // Panda's css({ ... }) writes the same key as a plain object key.
  assert.deepStrictEqual(lines('const card = css({ _hover: { transform: "scale(1.05)" } });\n'), [1]);
  assert.deepStrictEqual(lines('const lift = { _hover: { transform: "translateY(-0.25rem)" } };\n'), [1]);
  // Quoted keys, and a qualifying function after another one in the value.
  assert.deepStrictEqual(lines('const card = css({ "_hover": { "transform": "scale(1.05)" } });\n'), [1]);
  assert.deepStrictEqual(lines('<Box _hover={{ transform: "rotate(3deg) scale(1.05)" }} />\n'), [1]);
  // A nested responsive value before the transform does not end the object.
  assert.deepStrictEqual(lines('<Box _hover={{ bg: { base: "red", md: "blue" }, transform: "scale(1.05)" }} />\n'), [1]);

  // A colour-only _hover, a scale under the limit, and a press-down stay quiet.
  assert.deepStrictEqual(lines('<Box _hover={{ bg: "gray.100" }} />\n'), []);
  assert.deepStrictEqual(lines('<Card _hover={{ transform: "scale(1.01)" }} />\n'), []);
  assert.deepStrictEqual(lines('<Card _hover={{ transform: "translateY(-0px)" }} />\n'), []);
  // A brace inside a quoted value does not open a nested object, so a sibling
  // transform outside the hover object is not read as one.
  assert.deepStrictEqual(lines(`const card = css({ _hover: { content: "'{'" }, transform: "scale(1.05)" });\n`), []);
  assert.deepStrictEqual(lines('<Button _active={{ transform: "scale(0.96)" }} />\n'), []);
  // A responsive object value for transform is read too (Chakra and Panda both accept it).
  assert.deepStrictEqual(lines('<Box _hover={{ transform: { base: "scale(1.05)" } }} />\n'), [1]);
  assert.deepStrictEqual(lines('const card = css({ _hover: { transform: { md: "translateY(-4px)" } } });\n'), [1]);
  // Still quiet when the responsive value is under the limit.
  assert.deepStrictEqual(lines('<Box _hover={{ transform: { base: "scale(1.01)" } }} />\n'), []);
  assert.deepStrictEqual(lines('<Box _hover={{ transform: { base: "translateY(0px)" } }} />\n'), []);
});

test("glow-shadow catches Android shadowColor on one line or with alpha", () => {
  const oneLine = '<TextView android:shadowColor="#7C3AED" android:shadowRadius="20" />';
  const multiLine = '<TextView\n    android:shadowColor="#807C3AED"\n    android:shadowRadius="20" />';
  assert.deepStrictEqual(scanSource(oneLine, "a.xml").map((f) => f.rule), ["glow-shadow"]);
  assert.deepStrictEqual(scanSource(multiLine, "a.xml").map((f) => f.rule), ["glow-shadow"]);

  // Semi-transparent black is a neutral shadow, not a colored glow.
  const neutral = '<TextView android:shadowColor="#80000000" android:shadowRadius="20" />';
  assert.deepStrictEqual(scanSource(neutral, "a.xml"), []);
});

test("sparkle-icon flags the singular and combined icon names", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // Issue #45: these gave no finding before the fix.
  assert.deepStrictEqual(rulesFor("<Sparkle />\n"), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor("<SparkleIcon />\n"), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor("<WandSparkles />\n"), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor("<WandSparklesIcon />\n"), ["sparkle-icon"]);
  // Still flagged, as before.
  assert.deepStrictEqual(rulesFor("<Sparkles />\n"), ["sparkle-icon"]);
  // Tabler IconSparkles
  assert.deepStrictEqual(rulesFor("<IconSparkles />\n"), ["sparkle-icon"]);
  // Tabler's filled and style-suffixed spellings are the same icon.
  assert.deepStrictEqual(rulesFor("<IconSparklesFilled />\n"), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor("<IconSparklesOutline />\n"), ["sparkle-icon"]);
  // A plain star is not a sparkle.
  assert.deepStrictEqual(rulesFor("<IconStar />\n"), []);
  assert.deepStrictEqual(rulesFor('import { IconSparkles } from "@tabler/icons-react";\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor("<IconStar />\n"), []);
  // A word that only contains the letters is a different component, not a
  // sparkle icon: word boundaries keep SparkleCounter unflagged.
  assert.deepStrictEqual(rulesFor("<SparkleCounter />\n"), []);
});

test("sparkle-icon leaves a sparkle emoji in a log call alone, as emoji-icon does", () => {
  const sparkles = (src, file = "build.ts") => scanSource(src, file).filter((f) => f.rule === "sparkle-icon").length;
  assert.strictEqual(sparkles('console.log("\u2728 Done!");\n'), 0);
  assert.strictEqual(sparkles("console.log(`\\n\u2728 Generated ${count} icons`);\n"), 0);
  assert.strictEqual(sparkles('logger.info("\u2728 ready");\n'), 0);
  assert.strictEqual(sparkles('print("\u2728 ready")\n', "a.swift"), 0);
  assert.strictEqual(sparkles("<span>\u2728 New</span>\n", "Badge.tsx"), 1);
  assert.strictEqual(sparkles('toast("\u2728 Saved");\n'), 1);
  assert.strictEqual(sparkles('console.log("Sparkles");\n<Sparkles />\n', "a.tsx"), 2);
});

test("sparkle-icon skips auto_fix_* used as a key or a variable name (issue #476)", () => {
  const lines = (src, file = "config.tsx") => scanSource(src, file).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  const src = [
    "export const config = {",
    "  auto_fix_off: true,",
    "  auto_fix_high?: false,",
    "};",
    "const auto_fix_normal = 1;",
    "let auto_fix_off;",
    'export const icon = <span className="material-icons">auto_fix_high</span>;',
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(src), [7]);
  assert.deepStrictEqual(lines("final a = Icon(Icons.auto_fix_high);\n", "icon.dart"), [1]);
  assert.deepStrictEqual(lines('<Icon name="auto_fix_normal" />\n'), [1]);
  assert.deepStrictEqual(lines("if (mode === auto_fix_off) {}\n"), [1]);
});

test("sparkle-icon flags Lucide Stars and Wand2 and Material auto_fix_high (issue #408)", () => {
  const lines = (src, file = "Toolbar.tsx") => scanSource(src, file).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  const src = [
    'import { Stars, Wand2 } from "lucide-react";',
    'import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";',
    "",
    "export const A = () => (",
    "  <>",
    "    <Stars />",
    "    <Wand2 />",
    "    <AutoFixHighIcon />",
    '    <span className="material-symbols-outlined">auto_fix_high</span>',
    "  </>",
    ");",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(src), [1, 2, 6, 7, 8, 9]);
  assert.deepStrictEqual(lines('import { Stars } from "lucide-react-native";\n'), [1]);
  assert.deepStrictEqual(lines('import { Stars as Shine } from "@lucide/svelte";\n'), [1]);
  assert.deepStrictEqual(lines('import { Stars } from "lucide-solid";\n<Stars />\n'), [1, 2]);
  assert.deepStrictEqual(lines('import { Stars } from "lucide-preact";\n'), [1]);
  assert.deepStrictEqual(lines("<StarsIcon />\n<LucideStars />\n"), [1, 2]);
  assert.deepStrictEqual(lines("import { MdAutoFixHigh } from \"react-icons/md\";\n"), [1]);
  assert.deepStrictEqual(lines("<AutoFixNormalOutlined />\n"), [1]);
  // Stars is a plain word and a common rating component: only Lucide's counts.
  assert.deepStrictEqual(lines("const stars = 5;\n<p>4 stars</p>\n"), []);
  assert.deepStrictEqual(lines('import { Stars } from "./Rating";\n<Stars rating={4} />\n'), []);
  assert.deepStrictEqual(lines("<Stars rating={4} />\n"), []);
  // An aliased Lucide import does not make a local Stars component a sparkle.
  assert.deepStrictEqual(lines('import { Stars as Shine } from "lucide-react";\nimport { Stars } from "./Rating";\n<Stars rating={4} />\n'), [1]);
});

test("sparkle-icon flags Ionicons sparkles-outline and sparkles-sharp on icons", () => {
  const rulesFor = (src) => scanSource(src, "a.html").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<ion-icon name="sparkles-outline"></ion-icon>\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<ion-icon name="sparkles-sharp"></ion-icon>\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<ion-icon name="sparkles"></ion-icon>\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor("<ion-icon [name]=\"'sparkles-outline'\"></ion-icon>\n"), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor("<ion-icon [icon]=\"'sparkles-outline'\"></ion-icon>\n"), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<ion-icon [icon]="sparklesOutline"></ion-icon>\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<ion-icon [name]="sparklesSharp"></ion-icon>\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<ion-icon name="\'sparkles-outline\'"></ion-icon>\n'), []);
  assert.deepStrictEqual(rulesFor("<IonIcon icon={sparklesOutline} />\n"), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<IonIcon icon={"sparkles-outline"} />\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<IonIcon title={<span />} icon={sparklesOutline} />\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<IonIcon title={/"/.source} icon={sparklesOutline} />\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<IonIcon onClick={() => /"/.test(value)} icon={sparklesOutline} />\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('<IonIcon onClick={() => { const icon = "sparkles-outline"; }} icon={sparklesOutline} />\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('import { sparklesSharp } from "ionicons/icons";\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('import { sparklesSharp as decoration } from "ionicons/icons";\n'), ["sparkle-icon"]);
  assert.deepStrictEqual(rulesFor('import { sparkles as decoration } from "ionicons/icons";\n'), ["sparkle-icon"]);
  // A form field or a CSS class that only shares the prefix stays quiet.
  assert.deepStrictEqual(rulesFor('<input name="sparkles-outline" />\n'), []);
  assert.deepStrictEqual(rulesFor('<div class="sparkles-outline-card"></div>\n'), []);
  assert.deepStrictEqual(rulesFor('<ion-icon name="home" data-icon="sparkles-outline"></ion-icon>\n'), []);
  assert.deepStrictEqual(rulesFor('<ion-icon name="home" data-name="sparkles-sharp"></ion-icon>\n'), []);
  assert.deepStrictEqual(rulesFor('<IonIcon icon={"sparkles-outline" + "-card"} />\n'), []);
  assert.deepStrictEqual(rulesFor('import { home as sparklesSharp } from "ionicons/icons";\n'), []);
  // A bare camelCase identifier outside an icon attribute or the ionicons import stays quiet.
  assert.deepStrictEqual(rulesFor("const variant = sparklesSharp;\n"), []);
  assert.deepStrictEqual(rulesFor('<ion-icon name="home"></ion-icon>\nconst icon = sparklesSharp;\n'), []);
  assert.deepStrictEqual(rulesFor('<IonIcon name="home" onClick={() => { const icon = "sparkles-outline"; }} />\n'), []);
  assert.deepStrictEqual(rulesFor('<IonIcon name="home" title="icon=\'sparkles-outline\'" />\n'), []);
  assert.deepStrictEqual(rulesFor('<IonIcon title={/"/.source} name="home" />\n'), []);
});

test("sparkle-icon flags MaterialIcons auto-awesome in React Native (issue #728)", () => {
  const sparkleLines = (src) => scanSource(src, "AiButton.tsx").filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  for (const name of ["auto-awesome", "auto-fix-high", "auto-fix-normal", "auto-fix-off"]) {
    assert.deepStrictEqual(sparkleLines(`<MaterialIcons name="${name}" size={20} color={tint} />\n`), [1], name);
  }
  assert.deepStrictEqual(sparkleLines('<MaterialIcons name={"auto-awesome"} size={20} />\n'), [1]);
  assert.deepStrictEqual(sparkleLines('<Icon icon="auto-awesome" />\n'), [1]);
  // Other icons, and the name on a tag that is not an icon, stay quiet.
  assert.deepStrictEqual(sparkleLines('<MaterialIcons name="auto-awesome-mosaic" />\n'), []);
  assert.deepStrictEqual(sparkleLines('<MaterialIcons name="auto-awesome-motion" />\n'), []);
  assert.deepStrictEqual(sparkleLines('<Setting name="auto-awesome" />\n'), []);
});

test("sparkle-icon flags sparkle-derived SF Symbols but not words containing sparkles", () => {
  const src = [
    "import SwiftUI",
    "struct A: View {",
    "  var body: some View {",
    "    VStack {",
    '      Image(systemName: "wand.and.sparkles")',
    '      Label("Summarize", systemImage: "sparkles.rectangle.stack")',
    '      Image(systemName: "sparkle")',
    '      Image(systemName: "sparkles")',
    '      Image(systemName: "wand.and.stars")',
    '      Image(systemName: "wand.and.stars.inverse")',
    '      Image(systemName: "wand.and.sparkles.inverse")',
    '      Text("sparkles.rectangle.stack\'s label")',
    '      Text("\'sparkles\'")',
    '      Text("not \\"sparkles\\" here")',
    "    }",
    "  }",
    "}",
    'let quietSymbols = ["sparkles_count", "no sparkles here"]',
  ].join("\n");

  const findings = scanSource(src, "a.swift").filter((f) => f.rule === "sparkle-icon");
  assert.deepStrictEqual(findings.map((f) => f.line), [5, 6, 7, 8, 9, 10, 11]);
});

test("sparkle-icon skips a Swift import of the Sparkle update framework (issue #1076)", () => {
  const sparkle = (src, file) => scanSource(src, file).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  const updater = [
    "import SwiftUI",
    "import Sparkle",
    "@_exported import Sparkle",
    "@testable import Sparkle",
    "  import Sparkle // updates",
    "",
    "let updater = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil)",
    "",
  ].join("\n");
  assert.deepStrictEqual(sparkle(updater, "UpdaterController.swift"), []);
  // A long block comment between import and the module name does not hide the import.
  assert.deepStrictEqual(sparkle(`import /* ${"x".repeat(300)} */ Sparkle\n`, "Updater.swift"), []);
  // Swift 6 access-level imports.
  assert.deepStrictEqual(sparkle("public import Sparkle\ninternal import Sparkle\n@preconcurrency private import Sparkle\n", "Updater.swift"), []);
  // A long line of Sparkle names, none of them an import, still reports.
  assert.deepStrictEqual(sparkle(`let icons = [${"Sparkle, ".repeat(2000)}]\n`, "Icons.swift"), [1]);
  // Real sparkle icons keep reporting, in Swift and in an import from an icon package.
  assert.deepStrictEqual(sparkle('import Sparkle\n\nImage(systemName: "sparkles")\n', "AskButton.swift"), [3]);
  assert.deepStrictEqual(sparkle('import { Sparkle } from "lucide-react";\n', "AskButton.tsx"), [1]);
  assert.deepStrictEqual(sparkle('import Sparkle from "./icons/Sparkle";\n', "AskButton.tsx"), [1]);
});

test("sparkle-icon ignores prose apostrophes but still scans later literals", () => {
  const doubleQuote = 'const view = <><p>Don\'t forget</p><Icon name="sparkles" /></>;';
  const singleQuote = "const view = <><p>Don't forget</p><Icon name='sparkles' /></>;";
  for (const src of [doubleQuote, singleQuote]) {
    assert.deepStrictEqual(scanSource(src, "a.tsx").map((f) => f.rule), ["sparkle-icon"]);
  }

  // Non-ASCII letters (NFC accented text, French elisions, NFD combining marks,
  // and Turkish letters) around a single prose apostrophe must neither swallow
  // later string literals nor keep trailing comments on the same line from being blanked.
  for (const prose of ["café's menu", "d'été", "cafe\u0301's", "Çağrı'nın"]) {
    const unicodeLiteral = [
      "export const Screen = () => (",
      "  <>",
      `    <p>${prose}</p>`,
      '    <Image systemName="wand.and.stars" />',
      "  </>",
      ");",
    ].join("\n");
    assert.deepStrictEqual(
      scanSource(unicodeLiteral, "Screen.tsx").map((f) => [f.line, f.rule]),
      [[4, "sparkle-icon"]],
      prose,
    );
  }

  const unicodeComment = "const view = <p>d'été</p>; // <Sparkles />\n";
  assert.deepStrictEqual(scanSource(unicodeComment, "Hero.tsx"), []);

  // Prose that ends in a keyword stays prose: contractions (also when another
  // contraction, a single-quoted phrase, or a single-quoted JSX attribute
  // follows on the same line), and apostrophes with no closing quote on the
  // same line.
  for (const prose of [
    "someone else's café",
    "someone else's café isn't open",
    "someone else's 'café'",
    "else's 'café'",
    "the default's fine",
    "the default's 'fine'",
    "the do's and don'ts",
    "the do's and 'rules'",
    "know the in's and 'outs'",
    "case'in sonucu",
    "return'ün değeri",
  ]) {
    const keywordProse = [
      "export const Screen = () => (",
      "  <>",
      `    <p>${prose}</p>`,
      '    <Image systemName="wand.and.stars" />',
      "  </>",
      ");",
    ].join("\n");
    assert.deepStrictEqual(
      scanSource(keywordProse, "Screen.tsx").map((f) => [f.line, f.rule]),
      [[4, "sparkle-icon"]],
      prose,
    );
    const keywordProseComment = `const view = <p>${prose}</p>; // <Sparkles />\n`;
    assert.deepStrictEqual(scanSource(keywordProseComment, "Screen.tsx"), [], prose);
  }

  // A single-quoted JSX attribute on the same line as a keyword-ending
  // possessive must still be scanned as an attribute literal, and any trailing
  // comment on that line must still be blanked.
  const proseBeforeSingleQuotedIconAttr = [
    "const view = <p>someone else's café <Image systemName='wand.and.stars' /></p>; // <Sparkles />",
    'const icon = <Image systemName="wand.and.stars" />;',
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(proseBeforeSingleQuotedIconAttr, "Screen.tsx").map((f) => [f.line, f.rule]),
    [[1, "sparkle-icon"], [2, "sparkle-icon"]],
  );
  const proseBeforeSingleQuotedPlainAttr = [
    "const view = <p>someone else's café <Image accessibilityLabel='photo' /></p>; // <Sparkles />",
    'const icon = <Image systemName="wand.and.stars" />;',
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(proseBeforeSingleQuotedPlainAttr, "Screen.tsx").map((f) => [f.line, f.rule]),
    [[2, "sparkle-icon"]],
  );
  const indentedProseBeforeSingleQuotedAttr = [
    "export const Screen = () => (",
    "  <p>",
    "    else's 'café' <Image accessibilityLabel='photo' />",
    "  </p>",
    "); // <Sparkles />",
    'const icon = <Image systemName="wand.and.stars" />;',
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(indentedProseBeforeSingleQuotedAttr, "Screen.tsx").map((f) => [f.line, f.rule]),
    [[6, "sparkle-icon"]],
  );

  // Dart raw strings such as r'é' start with `r` before `'`, which must still
  // open a string literal rather than being skipped as a prose apostrophe.
  const dartRaw = "final label = r'é';\nfinal icon = \"wand.and.stars\"; // Sparkles\n";
  assert.deepStrictEqual(
    scanSource(dartRaw, "screen.dart").map((f) => [f.line, f.rule]),
    [[2, "sparkle-icon"]],
  );
  const dartRawComment = "final label = r'é'; // Sparkles\n";
  assert.deepStrictEqual(scanSource(dartRawComment, "screen.dart"), []);
  const dartRawBackslash = "final sep = r'\\';\nfinal icon = \"wand.and.stars\"; // Sparkles\n";
  assert.deepStrictEqual(
    scanSource(dartRawBackslash, "screen.dart").map((f) => [f.line, f.rule]),
    [[2, "sparkle-icon"]],
  );
});

test("sparkle-icon scans nested Swift interpolation and raw strings", () => {
  const interpolation = "let label = \"Icon: \\(Image(systemName: \"sparkles\"))\"";
  assert.deepStrictEqual(scanSource(interpolation, "a.swift").map((f) => f.rule), ["sparkle-icon"]);

  assert.deepStrictEqual(scanSource('let icon = #"sparkles"#', "a.swift").map((f) => f.rule), ["sparkle-icon"]);

  const prose = "let label = #\"Use \"'sparkles'\" as text\"#";
  assert.deepStrictEqual(scanSource(prose, "a.swift"), []);
});

test("sparkle-icon flags Iconify and Nuxt sparkle icon names, not prose or unrelated icons", () => {
  const vue = [
    "<template>",
    '  <Icon icon="lucide:sparkles" />',
    '  <UIcon name="i-lucide-sparkles" />',
    '  <Icon icon="mdi:sparkle" />',
    '  <Icon icon="heroicons:sparkles" />',
    '  <Icon icon="ph:sparkle" />',
    '  <Icon icon="tabler:sparkles" />',
    '  <i class="ri-sparkling-line"></i>',
    '  <i class="ri-sparkling-2-fill"></i>',
    '  <p>Add some sparkles</p>',
    '  <span>sparkling water</span>',
    '  <Icon icon="lucide:star" />',
    "</template>",
  ].join("\n");
  const findings = scanSource(vue, "Badge.vue").filter((f) => f.rule === "sparkle-icon");
  assert.deepStrictEqual(findings.map((f) => f.line), [2, 3, 4, 5, 6, 7, 8, 9]);
});

test("sparkle-icon flags Iconify sparkle names with a style or size, not near misses (issue #652)", () => {
  const sparkleLines = (src) => scanSource(src, "Hero.vue", { kind: "web" }).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  const flagged = [
    "lucide:sparkles",
    "i-lucide-sparkles",
    "heroicons:sparkles-solid",
    "heroicons:sparkles-20-solid",
    "ph:sparkle-fill",
    "ph:sparkle-bold",
    "tabler:sparkles-filled",
    "lucide:wand-sparkles",
    "material-symbols:auto-awesome",
    "material-symbols:auto-awesome-outline",
    "ic:outline-auto-awesome",
    "ic:baseline-auto-awesome",
    "i-heroicons-sparkles-20-solid",
    "i-ph-sparkle-fill",
    "i-material-symbols-auto-awesome",
  ];
  for (const name of flagged) {
    assert.deepStrictEqual(sparkleLines(`<Icon name="${name}" />\n`), [1], name);
  }
  const quiet = [
    "material-symbols:auto-awesome-mosaic",
    "material-symbols:auto-awesome-motion",
    "heroicons:sparkles-banner",
  ];
  for (const name of quiet) {
    assert.deepStrictEqual(sparkleLines(`<Icon name="${name}" />\n`), [], name);
  }
  assert.deepStrictEqual(sparkleLines('<div class="sparkles-banner"></div>\n'), []);
});

test("sparkle-icon flags Android sparkle drawables, not settings keys (issue #572)", () => {
  const sparkleLines = (src, file) => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  const layout = (tag) => `<LinearLayout>\n  ${tag}\n</LinearLayout>\n`;
  assert.deepStrictEqual(sparkleLines(layout('<ImageButton android:src="@drawable/ic_auto_awesome_24" />'), "toolbar.xml"), [2]);
  assert.deepStrictEqual(sparkleLines(layout('<ImageButton android:src="@drawable/ic_auto_fix_high_24" />'), "toolbar.xml"), [2]);
  assert.deepStrictEqual(sparkleLines(layout('<ImageView app:srcCompat="@drawable/twotone_auto_fix_off" />'), "toolbar.xml"), [2]);
  assert.deepStrictEqual(sparkleLines("fab.setImageResource(R.drawable.baseline_auto_awesome_24)\n", "MainActivity.kt"), [1]);
  assert.deepStrictEqual(sparkleLines("fab.setImageResource(R.drawable.outline_auto_fix_normal_20)\n", "MainActivity.kt"), [1]);
  assert.deepStrictEqual(sparkleLines("fab.setImageResource(R.drawable.auto_awesome)\n", "MainActivity.kt"), [1]);
  assert.deepStrictEqual(sparkleLines("fab.setImageResource(R.drawable.ic_baseline_auto_awesome_24)\n", "MainActivity.kt"), [1]);

  assert.deepStrictEqual(sparkleLines("val auto_awesome_enabled = true\n", "Settings.kt"), []);
  assert.deepStrictEqual(sparkleLines('<resources>\n  <string name="auto_awesome_title">Magic</string>\n</resources>\n', "strings.xml"), []);
  assert.deepStrictEqual(sparkleLines(layout('<ImageButton android:src="@drawable/ic_awesome_24" />'), "toolbar.xml"), []);
});

test("sparkle-icon flags Flutter's rounded, outlined and sharp sparkle icons (issue #727)", () => {
  const sparkleLines = (src) => scanSource(src, "ai_button.dart", { kind: "mobile" }).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  for (const base of ["auto_awesome", "auto_fix_high", "auto_fix_normal", "auto_fix_off"]) {
    for (const style of ["_rounded", "_outlined", "_sharp"]) {
      assert.deepStrictEqual(sparkleLines(`const Icon(Icons.${base}${style})\n`), [1], base + style);
    }
  }
  // Different icons, in any style, stay quiet.
  for (const icon of ["auto_awesome_mosaic", "auto_awesome_motion", "auto_awesome_mosaic_rounded", "auto_awesome_motion_sharp"]) {
    assert.deepStrictEqual(sparkleLines(`const Icon(Icons.${icon})\n`), [], icon);
  }
  // A key or a variable named like the icon is not an icon (#476).
  assert.deepStrictEqual(sparkleLines("final auto_fix_high_rounded = true;\n"), []);
  assert.deepStrictEqual(sparkleLines("const prefs = { auto_fix_high_rounded: 1 };\n"), []);
});

test("sparkle-icon flags Flutter's CupertinoIcons.sparkles (issue #759)", () => {
  const sparkleLines = (src) => scanSource(src, "lib/note_page.dart", { kind: "mobile" }).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  assert.deepStrictEqual(sparkleLines("CupertinoButton(onPressed: summarize, child: const Icon(CupertinoIcons.sparkles))\n"), [1]);
  assert.deepStrictEqual(sparkleLines("final icon = CupertinoIcons.sparkles;\n"), [1]);
  // Other Cupertino icons, and a variable named sparkles, stay quiet.
  for (const src of ["const Icon(CupertinoIcons.star)\n", "const Icon(CupertinoIcons.star_fill)\n", "final sparkles = 3;\n"]) {
    assert.deepStrictEqual(sparkleLines(src), [], src);
  }
});

test("sparkle-icon flags Flutter's Lucide, Phosphor and Font Awesome sparkle icons (issue #842)", () => {
  const sparkleLines = (src) => scanSource(src, "lib/ask_ai_button.dart", { kind: "mobile" }).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  for (const src of [
    "Icon(LucideIcons.sparkles)\n",
    "Icon(LucideIcons.sparkle)\n",
    "Icon(PhosphorIcons.sparkle())\n",
    "Icon(PhosphorIcons.sparkle)\n",
    "FaIcon(FontAwesomeIcons.wandMagicSparkles)\n",
  ]) {
    assert.deepStrictEqual(sparkleLines(src), [1], src);
  }
  for (const style of ["Regular", "Bold", "Fill", "Light", "Thin", "Duotone"]) {
    assert.deepStrictEqual(sparkleLines(`Icon(PhosphorIcons${style}.sparkle)\n`), [1], style);
  }
  // Other icons from the same packages, and a plain variable, stay quiet.
  for (const src of ["Icon(LucideIcons.star)\n", "Icon(PhosphorIconsBold.star)\n", "final sparkles = 3;\n", "final sparkleCount = 3;\n"]) {
    assert.deepStrictEqual(sparkleLines(src), [], src);
  }
});

test("sparkle-icon flags react-icons sparkle names, not unrelated icons", () => {
  const sparkleLines = (src) => scanSource(src, "Ai.tsx").filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  // Issue #197: the repro.
  const repro = 'import { HiSparkles } from "react-icons/hi2";\nimport { MdAutoAwesome } from "react-icons/md";\n\nexport function AiBadge() {\n  return <HiSparkles />;\n}\n';
  assert.deepStrictEqual(sparkleLines(repro), [1, 2, 5]);
  for (const name of ["HiSparkles", "HiOutlineSparkles", "LuSparkles", "TbSparkles", "PiSparkle", "IoSparklesSharp", "IoSparklesOutline", "MdAutoAwesome", "MdOutlineAutoAwesome", "RiSparklingLine", "RiSparklingFill", "RiSparkling2Line", "RiSparkling2Fill"]) {
    assert.deepStrictEqual(sparkleLines(`<${name} />\n`), [1], name);
  }
  for (const name of ["HiStar", "MdAutoGraph", "SparkleCounter"]) {
    assert.deepStrictEqual(sparkleLines(`<${name} />\n`), [], name);
  }
});

test("sparkle-icon flags react-icons FaWandMagicSparkles and GiSparkles (issue #780)", () => {
  const sparkleLines = (src) => scanSource(src, "Toolbar.tsx", { kind: "web" }).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  // Reported in the import and in the JSX tag, like HiSparkles.
  assert.deepStrictEqual(sparkleLines('import { FaWandMagicSparkles } from "react-icons/fa6";\n\nexport const Rewrite = () => <button><FaWandMagicSparkles /> Rewrite</button>;\n'), [1, 3]);
  assert.deepStrictEqual(sparkleLines('import { GiSparkles } from "react-icons/gi";\n\nexport const Ask = () => <button><GiSparkles /> Ask</button>;\n'), [1, 3]);
  // The Font Awesome object name keeps working.
  assert.deepStrictEqual(sparkleLines('import { faWandMagicSparkles } from "@fortawesome/free-solid-svg-icons";\n'), [1]);
  // Other Font Awesome and Game Icons names stay quiet.
  for (const name of ["FaWandMagic", "FaStar", "GiStarsStack"]) {
    assert.deepStrictEqual(sparkleLines(`<${name} />\n`), [], name);
  }
});

test("sparkle-icon flags MUI AutoAwesomeIcon and styled variants (issue #227)", () => {
  const sparkleLines = (src, file = "AiBadge.tsx") => scanSource(src, file).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  // Issue #227 repro:
  const repro = [
    'import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";',
    'import { AutoAwesomeOutlined } from "@mui/icons-material";',
    "",
    "export function AiBadge() {",
    "  return <AutoAwesomeIcon />;",
    "}",
  ].join("\n");
  assert.deepStrictEqual(sparkleLines(repro), [1, 2, 5]);

  for (const name of ["AutoAwesomeIcon", "AutoAwesomeOutlined", "AutoAwesomeRounded", "AutoAwesomeSharp", "AutoAwesomeTwoTone", "AutoAwesomeOutlinedIcon", "AutoAwesomeTwoToneIcon"]) {
    assert.deepStrictEqual(sparkleLines(`<${name} />\n`), [1], name);
  }

  // Unrelated AutoAwesomeMosaic and AutoAwesomeMotion stay quiet
  for (const name of ["AutoAwesomeMosaic", "AutoAwesomeMotion", "AutoAwesomeMosaicOutlined", "AutoAwesomeMotionRounded", "AutoAwesomeMosaicIcon", "AutoAwesomeMotionOutlinedIcon"]) {
    assert.deepStrictEqual(sparkleLines(`<${name} />\n`), [], name);
  }
});

test("sparkle-icon flags Font Awesome's wand-magic-sparkles, not the plain wand", () => {
  const sparkleLines = (src) => scanSource(src, "Ai.tsx").filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  // Issue #198.
  assert.deepStrictEqual(sparkleLines('import { faWandMagicSparkles } from "@fortawesome/free-solid-svg-icons";\n'), [1]);
  assert.deepStrictEqual(sparkleLines('<i className="fa-solid fa-wand-magic-sparkles" />\n'), [1]);
  assert.deepStrictEqual(sparkleLines('<i class="fa-wand-magic-sparkles text-lg"></i>\n'), [1]);
  assert.deepStrictEqual(sparkleLines('import { faWandMagic } from "@fortawesome/free-solid-svg-icons";\n'), []);
  assert.deepStrictEqual(sparkleLines('<i className="fa-solid fa-wand-magic" />\n'), []);
  assert.deepStrictEqual(sparkleLines('<FontAwesomeIcon icon="wand-magic-sparkles" />\n'), [1]);
  assert.deepStrictEqual(sparkleLines('<FontAwesomeIcon icon="wand-magic" />\n'), []);
});

test("sparkle-icon flags Font Awesome's faSparkles and fa-sparkles (issue #267)", () => {
  const sparkleLines = (src) => scanSource(src, "Ai.tsx").filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  assert.deepStrictEqual(sparkleLines('import { faSparkles } from "@fortawesome/pro-solid-svg-icons";\n'), [1]);
  assert.deepStrictEqual(sparkleLines('<i className="fa-solid fa-sparkles" />\n'), [1]);
  assert.deepStrictEqual(sparkleLines('<i class="fa-sparkles text-lg"></i>\n'), [1]);
  assert.deepStrictEqual(sparkleLines('import { faStar } from "@fortawesome/free-solid-svg-icons";\n'), []);
  assert.deepStrictEqual(sparkleLines('<i className="fa-solid fa-star" />\n'), []);
  assert.deepStrictEqual(sparkleLines('const copy = "magic sparkles in the sky";\n'), []);
  assert.deepStrictEqual(sparkleLines('<i className="fa-solid fa-wand-magic-sparkles" />\n'), [1]);
});

test("sparkle-icon flags Bootstrap Icons' BsStars and bi-stars, not the single rating star (issue #282)", () => {
  const sparkleLines = (src, file = "Ask.tsx") => scanSource(src, file).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  // Issue #282 repro:
  const repro = [
    'import { BsStars } from "react-icons/bs";',
    "",
    "export const Ask = () => <button><BsStars /> Ask</button>;",
    'export const Old = () => <i className="bi bi-stars" />;',
  ].join("\n");
  assert.deepStrictEqual(sparkleLines(repro), [1, 3, 4]);

  // Plain HTML
  assert.deepStrictEqual(sparkleLines('<i class="bi-stars"></i>\n', "index.html"), [1]);
  assert.deepStrictEqual(sparkleLines('<i class="bi bi-stars fs-4"></i>\n', "index.html"), [1]);

  // The single star used for ratings stays quiet
  assert.deepStrictEqual(sparkleLines('import { BsStar, BsStarFill, BsStarHalf } from "react-icons/bs";\n'), []);
  assert.deepStrictEqual(sparkleLines("const Rating = () => <><BsStarFill /><BsStarHalf /><BsStar /></>;\n"), []);
  assert.deepStrictEqual(sparkleLines('<i className="bi bi-star" />\n'), []);
  assert.deepStrictEqual(sparkleLines('<i className="bi bi-star-fill" />\n'), []);
  assert.deepStrictEqual(sparkleLines('<i className="bi bi-star-half" />\n'), []);
  // Longer names that only start the same way
  assert.deepStrictEqual(sparkleLines("const BsStarsRow = () => null;\n"), []);
  assert.deepStrictEqual(sparkleLines('<i className="bi-stars-row" />\n'), []);
  assert.deepStrictEqual(sparkleLines('<i className="kbi-stars" />\n'), []);
});

test("sparkle-icon flags Fluent UI's SparkleRegular, SparkleFilled and their sized names (issue #324)", () => {
  const sparkleLines = (src, file = "Ask.tsx") => [...new Set(scanSource(src, file).filter((f) => f.rule === "sparkle-icon").map((f) => f.line))];
  // Issue #324 repro:
  const repro = [
    'import { Sparkle24Regular, Sparkle20Filled } from "@fluentui/react-icons";',
    "",
    "export const Ask = () => <button><Sparkle24Regular /> Ask</button>;",
  ].join("\n");
  assert.deepStrictEqual(sparkleLines(repro), [1, 3]);

  // The unsized names and every size the package ships
  for (const style of ["Regular", "Filled"]) {
    for (const size of ["", "12", "16", "20", "24", "28", "32", "48"]) {
      const name = `Sparkle${size}${style}`;
      assert.deepStrictEqual(sparkleLines(`const Ask = () => <${name} />;\n`), [1], name);
    }
  }

  // Other Fluent icons stay quiet
  assert.deepStrictEqual(sparkleLines('import { Star24Regular, StarFilled } from "@fluentui/react-icons";\n'), []);
  assert.deepStrictEqual(sparkleLines("const Rating = () => <><Star24Regular /><StarFilled /></>;\n"), []);
  // Longer names that only start or end the same way
  assert.deepStrictEqual(sparkleLines("const SparkleCounter = () => null;\n"), []);
  assert.deepStrictEqual(sparkleLines("const Sparkle24RegularBadge = () => null;\n"), []);
  assert.deepStrictEqual(sparkleLines("const MySparkleFilled = () => null;\n"), []);
  assert.deepStrictEqual(sparkleLines("const Sparkle24 = 24;\n"), []);
});

test("sparkle-icon recognizes Iconoir's Sparks variants (issue #344)", () => {
  const source = [
    'import { Sparks, SparksSolid } from "iconoir-react";',
    "",
    "export const Ask = () => <button><Sparks /> Ask</button>;",
    "export const Draft = () => <button><SparksSolid /> Draft</button>;",
    "export const Chart = () => <><Sparkline /><SparksCounter /></>;",
  ].join("\n");
  const lines = scanSource(source, "Ask.tsx", { kind: "web" })
    .filter((finding) => finding.rule === "sparkle-icon")
    .map((finding) => finding.line);
  assert.deepStrictEqual([...new Set(lines)], [1, 3, 4]);
});

test("blankComments keeps slashes inside Swift raw strings and still finds later symbols", () => {
  const src = [
    'let label = #"A "// B"#',
    'let icon = Image(systemName: "sparkles")',
  ].join("\n");

  assert.ok(blankComments(src, "swift").includes("// B"));
  assert.deepStrictEqual(scanSource(src, "a.swift").map((f) => f.rule), ["sparkle-icon"]);
});

test("glow-shadow flags #0000ff and a saturated second color in a shadow list, but not whole-black or neutral-only lists", () => {
  const flagged = [
    '<div className="shadow-[0_0_40px_#0000ff]">x</div>',
    '<div className="shadow-[0_1px_2px_rgba(128,128,128,0.2),0_0_40px_rgba(124,58,237,0.5)]">x</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(flagged, "a.tsx").map((f) => f.rule), ["glow-shadow", "glow-shadow"]);

  const notFlagged = [
    '<div className="shadow-[0_0_40px_#000]">x</div>',
    '<div className="shadow-[0_0_40px_#000000]">x</div>',
    '<div className="shadow-[0_0_40px_#00000080]">x</div>',
    '<div className="shadow-[0_2px_8px_rgba(0,0,0,0.2)]">x</div>',
    '<div className="shadow-[0_1px_2px_rgba(0,0,0,0.2),0_2px_8px_rgba(128,128,128,0.3)]">x</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(notFlagged, "a.tsx"), []);
});

test("glass-everywhere counts Tailwind's backdrop-filter backdrop-blur-md pair as one surface (issue #1078)", () => {
  const rules = (src, file = "Nav.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line);
  const el = (c) => `<div className="${c}" />`;
  const pair = "backdrop-filter backdrop-blur-md bg-white/70";
  // Two elements with the Tailwind v2 pair are two surfaces, like the v3 form, so they stay quiet; three report.
  assert.deepStrictEqual(rules([el(pair), el(pair)].join("\n")), []);
  assert.deepStrictEqual(rules([el("backdrop-blur-md bg-white/70"), el("backdrop-blur-md bg-white/70")].join("\n")), []);
  assert.deepStrictEqual(rules([el(pair), el(pair), el(pair)].join("\n")), [1]);
  assert.deepStrictEqual(rules([el("backdrop-blur-md bg-white/70"), el("backdrop-blur-md bg-white/70"), el("backdrop-blur-md bg-white/70")].join("\n")), [1]);
  // The pair in the other order, and the filter class on its own, add no surface.
  assert.deepStrictEqual(rules([el("backdrop-blur-md backdrop-filter"), el("backdrop-filter backdrop-blur-lg")].join("\n")), []);
  assert.deepStrictEqual(rules([el("backdrop-filter"), el("backdrop-filter"), el("backdrop-filter")].join("\n")), []);
  // CSS backdrop-filter declarations still count as before.
  const css = (n) => Array.from({ length: n }, (_, i) => `.glass${i} { backdrop-filter: blur(12px); }`).join("\n");
  assert.deepStrictEqual(rules(css(3), "glass.css"), [1]);
  assert.deepStrictEqual(rules(css(2), "glass.css"), []);
});

test("glass-everywhere counts Tailwind backdrop-blur classes", () => {
  // The three lines from issue #50.
  const flagged = [
    '<div className="backdrop-blur-xl bg-white/10">a</div>',
    '<div className="backdrop-blur-md bg-black/20">b</div>',
    '<div className="backdrop-blur-lg bg-white/5">c</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(flagged, "a.tsx").map((f) => f.rule), ["glass-everywhere"]);

  // Two blur surfaces are not enough.
  const two = flagged.split("\n").slice(0, 2).join("\n");
  assert.deepStrictEqual(scanSource(two, "a.tsx"), []);

  // Bare and arbitrary-value classes count too.
  const mixed = [
    '<div className="backdrop-blur">a</div>',
    '<div className="backdrop-blur-[8px]">b</div>',
    '<div className="backdrop-blur-sm">c</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(mixed, "a.tsx").map((f) => f.rule), ["glass-everywhere"]);

  // Custom classes or CSS custom properties containing backdrop-blur are ignored.
  const prefixed = [
    '<div className="no-backdrop-blur-md">a</div>',
    '<div className="my-backdrop-blur">b</div>',
    '<div className="hover:no-backdrop-blur">c</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(prefixed, "a.tsx"), []);

  // backdrop-blur-none removes the blur, so it does not count toward the three.
  const withNone = [
    '<div className="backdrop-blur-none">a</div>',
    '<div className="backdrop-blur-md">b</div>',
    '<div className="backdrop-blur-lg">c</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(withNone, "a.tsx"), []);
});

test("glass-everywhere does not count backdrop-filter named in transition or will-change (issue #1135)", () => {
  const lines = (src, file = "a.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line);
  // The issue's repro: two blur surfaces each, so all stay quiet.
  assert.deepStrictEqual(lines(".nav { backdrop-filter: blur(8px); transition: backdrop-filter 0.2s; }\n.sheet { backdrop-filter: blur(4px); }\n"), []);
  assert.deepStrictEqual(lines(".nav { backdrop-filter: blur(8px); will-change: backdrop-filter; }\n.sheet { backdrop-filter: blur(4px); }\n"), []);
  assert.deepStrictEqual(lines('<nav className="backdrop-blur-md transition-[backdrop-filter]" />\n<div className="backdrop-blur-sm" />\n', "Nav.tsx"), []);
  assert.deepStrictEqual(lines(".nav { backdrop-filter: blur(8px); transition-property: opacity, backdrop-filter; }\n.sheet { backdrop-filter: blur(4px); }\n"), []);
  assert.deepStrictEqual(lines(".nav { -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); transition: -webkit-backdrop-filter .2s, backdrop-filter .2s; }\n.sheet { backdrop-filter: blur(4px); }\n"), []);
  // Three real surfaces still report, in CSS, a JS style key and a Tailwind arbitrary value.
  assert.deepStrictEqual(lines(".nav { backdrop-filter: blur(8px); }\n.sheet { backdrop-filter: blur(4px); }\n.card { backdrop-filter: blur(4px); }\n"), [1]);
  assert.deepStrictEqual(lines('<nav style={{ "backdrop-filter": "blur(8px)" }} />\n<div className="[backdrop-filter:blur(4px)]" />\n<div className="backdrop-blur" />\n', "Nav.tsx"), [1]);
});

test("glass-everywhere does not count CSS backdrop-filter: none", () => {
  // The repro from issue #321: the stylesheet turns the blur off for print.
  const quiet = [
    ".nav { backdrop-filter: blur(12px); }",
    ".modal { backdrop-filter: blur(20px); }",
    "@media print {",
    "  .nav, .modal { backdrop-filter: none; }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(scanSource(quiet, "glass.css"), []);

  // Any spacing, and the -webkit- prefixed form, are left out too.
  const spaced = [
    ".a { backdrop-filter:none; }",
    ".b { backdrop-filter :  none; }",
    ".c { -webkit-backdrop-filter: none; }",
    ".d { backdrop-filter: blur(8px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(spaced, "glass.css"), []);

  // A "none" declaration in the other form must not hide a real blur (CodeRabbit review on #331).
  const noneThenPrefixed = [
    ".a { backdrop-filter: none; -webkit-backdrop-filter: blur(8px); }",
    ".b { backdrop-filter: none; -webkit-backdrop-filter: blur(8px); }",
    ".c { backdrop-filter: none; -webkit-backdrop-filter: blur(8px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(noneThenPrefixed, "glass.css").map((f) => f.rule), ["glass-everywhere"]);
  const prefixedNoneThenBlur = [
    ".a { -webkit-backdrop-filter: none; backdrop-filter: blur(8px); }",
    ".b { -webkit-backdrop-filter: none; backdrop-filter: blur(8px); }",
    ".c { -webkit-backdrop-filter: none; backdrop-filter: blur(8px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(prefixedNoneThenBlur, "glass.css").map((f) => f.rule), ["glass-everywhere"]);

  // Three real blur surfaces are still flagged, even with a `none` rule in the file.
  const flagged = [
    ".a { backdrop-filter: blur(12px); }",
    ".b { backdrop-filter: blur(16px); }",
    ".c { backdrop-filter: blur(20px); }",
    "@media print { .a { backdrop-filter: none; } }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(flagged, "glass.css").map((f) => f.rule), ["glass-everywhere"]);
});

test("glass-everywhere counts backdropFilter in JS style objects", () => {
  // The repro from issue #288.
  const flagged = [
    'const glass = { backdropFilter: "blur(12px)", background: "rgba(255,255,255,0.1)" };',
    "export const Nav = () => <nav style={glass}>Nav</nav>;",
    'export const Card = () => <div style={{ backdropFilter: "blur(16px)" }}>Card</div>;',
    'export const Modal = () => <div style={{ backdropFilter: "blur(20px)" }}>Modal</div>;',
  ].join("\n");
  assert.deepStrictEqual(scanSource(flagged, "Glass.tsx").map((f) => f.rule), ["glass-everywhere"]);

  // Two blur surfaces are not enough.
  const two = flagged.split("\n").slice(0, 3).join("\n");
  assert.deepStrictEqual(scanSource(two, "Glass.tsx"), []);

  // backdropFilter: "none" removes the blur, so it does not count toward the three.
  const withNone = [
    "<div style={{ backdropFilter: 'none' }}>a</div>",
    '<div style={{ "backdropFilter": "none" }}>a2</div>',
    '<div style={{ backdropFilter: "blur(16px)" }}>b</div>',
    '<div style={{ backdropFilter: "blur(20px)" }}>c</div>',
  ].join("\n");
  assert.deepStrictEqual(scanSource(withNone, "a.tsx"), []);
});

test("glass-everywhere counts a -webkit-backdrop-filter next to backdrop-filter once (issue #298)", () => {
  // The repro from issue #298: two surfaces, each written with the Safari
  // prefix next to the standard property, stay quiet.
  const prefixed = [
    ".nav {",
    "  -webkit-backdrop-filter: blur(12px);",
    "  backdrop-filter: blur(12px);",
    "}",
    ".modal {",
    "  -webkit-backdrop-filter: blur(20px);",
    "  backdrop-filter: blur(20px);",
    "}",
  ].join("\n");
  assert.deepStrictEqual(scanSource(prefixed, "glass.css"), []);

  // Three surfaces written with both properties are still flagged.
  const three = [
    prefixed,
    ".sheet {",
    "  -webkit-backdrop-filter: blur(8px);",
    "  backdrop-filter: blur(8px);",
    "}",
  ].join("\n");
  assert.deepStrictEqual(scanSource(three, "glass.css").map((f) => f.rule), ["glass-everywhere"]);

  // Three surfaces with only the standard property are still flagged.
  const plain = [
    ".nav { backdrop-filter: blur(12px); }",
    ".modal { backdrop-filter: blur(20px); }",
    ".sheet { backdrop-filter: blur(8px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(plain, "glass.css").map((f) => f.rule), ["glass-everywhere"]);

  // CSS custom properties containing backdrop-filter are not blur surfaces.
  const customProp = [
    ":root { --nav-backdrop-filter: blur(12px); --modal-backdrop-filter: blur(20px); --sheet-backdrop-filter: blur(8px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(customProp, "glass.css").map((f) => f.rule), []);

  // The same pair written standard-first also counts as one surface.
  const reversed = [
    ".nav {",
    "  backdrop-filter: blur(12px);",
    "  -webkit-backdrop-filter: blur(12px);",
    "}",
    ".modal {",
    "  backdrop-filter: blur(20px);",
    "  -webkit-backdrop-filter: blur(20px);",
    "}",
  ].join("\n");
  assert.deepStrictEqual(scanSource(reversed, "glass.css"), []);

  const apart = [
    ".nav { -webkit-backdrop-filter: blur(12px); background: rgba(0, 0, 0, 0.4); backdrop-filter: blur(12px); }",
    ".modal { backdrop-filter: blur(20px); color: white; -webkit-backdrop-filter: blur(20px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(apart, "glass.css"), []);

  const prefixOnly = [
    ".a { -webkit-backdrop-filter: blur(8px); }",
    ".b { -webkit-backdrop-filter: blur(12px); }",
    ".c { -webkit-backdrop-filter: blur(16px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(prefixOnly, "glass.css").map((f) => f.rule), ["glass-everywhere"]);

  const mixed = [
    ".a { -webkit-backdrop-filter: blur(8px); }",
    ".b { backdrop-filter: blur(12px); }",
    ".c { backdrop-filter: blur(16px); }",
  ].join("\n");
  assert.deepStrictEqual(scanSource(mixed, "glass.css").map((f) => f.rule), ["glass-everywhere"]);
});

test("glass-everywhere counts a BackdropFilter and its ImageFilter.blur once (issue #465)", () => {
  const surface = "BackdropFilter(filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10), child: header),";
  assert.deepStrictEqual(scanSource([surface, surface].join("\n"), "glass.dart"), []);
  assert.deepStrictEqual(
    scanSource([surface, surface, surface].join("\n"), "glass.dart").map((f) => f.rule),
    ["glass-everywhere"],
  );

  // Prefixed import, with the filter on its own line.
  const prefixed = "BackdropFilter(\n  filter: ui.ImageFilter.blur(sigmaX: 10),\n  child: header,\n),";
  assert.deepStrictEqual(scanSource([prefixed, prefixed].join("\n"), "glass.dart"), []);

  // A blur outside a BackdropFilter's filter is still its own surface.
  const own = "ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 4), child: photo),";
  const nested = `BackdropFilter(filter: ImageFilter.blur(sigmaX: 10), child: ${own}),`;
  assert.deepStrictEqual(
    scanSource([nested, surface].join("\n"), "glass.dart").map((f) => f.rule),
    ["glass-everywhere"],
  );
});

test("glass-everywhere counts Compose Haze surfaces (issue #573)", () => {
  const rulesFor = (src, file = "HomeScreen.kt") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line);
  // Issue #573 repro: three Haze surfaces in one file are reported once, at the first.
  assert.deepStrictEqual(rulesFor("Box(Modifier.hazeEffect(state = hazeState))\nTopAppBar(modifier = Modifier.hazeEffect(state = hazeState))\nNavigationBar(modifier = Modifier.hazeEffect(state = hazeState))\n"), [1]);
  assert.deepStrictEqual(rulesFor("Column(Modifier.hazeChild(state = hazeState))\nRow(Modifier.hazeChild(state = hazeState))\nBox(Modifier.hazeEffect(state = hazeState))\n"), [1]);
  // Near misses: a single or a pair of surfaces, the content under the glass, and a plain blur.
  assert.deepStrictEqual(rulesFor("Box(Modifier.hazeEffect(state = hazeState))\nText(\"a\")\n"), []);
  assert.deepStrictEqual(rulesFor("Box(Modifier.hazeSource(state = s))\nTopAppBar(Modifier.hazeSource(state = s))\nNav(Modifier.hazeSource(state = s))\n"), []);
  assert.deepStrictEqual(rulesFor("Box(Modifier.blur(20.dp))\nRow(Modifier.blur(20.dp))\nColumn(Modifier.blur(20.dp))\n"), []);
  // react-native-blur's VibrancyView is a glass surface too.
  assert.deepStrictEqual(scanSource('<VibrancyView blurType="light" /><VibrancyView blurType="light" /><VibrancyView blurType="light" />\n', "Row.tsx", { kind: "mobile" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line), [1]);
  assert.deepStrictEqual(scanSource('<VibrancyView blurType="light" /><VibrancyView blurType="light" />\n', "Row.tsx", { kind: "mobile" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line), []);
});

test("glass-everywhere counts UIKit UIBlurEffect surfaces (issue #466)", () => {
  const blur = (style) => `let v = UIVisualEffectView(effect: UIBlurEffect(style: .${style}))`;
  const two = ["import UIKit", blur("systemMaterial"), blur("systemThinMaterial")].join("\n");
  assert.deepStrictEqual(scanSource(two, "Blur.swift"), []);
  const three = [two, blur("systemUltraThinMaterial")].join("\n");
  assert.deepStrictEqual(scanSource(three, "Blur.swift").map((f) => f.rule), ["glass-everywhere"]);
});

test("glass-everywhere counts UIKit UIGlassEffect surfaces (issue #840)", () => {
  const glass = "let v = UIVisualEffectView(effect: UIGlassEffect())";
  const clear = "let c = UIVisualEffectView(effect: UIGlassEffect(style: .clear))";
  const three = ["import UIKit", glass, clear, glass].join("\n");
  assert.deepStrictEqual(scanSource(three, "Player.swift").map((f) => f.rule), ["glass-everywhere"]);
  // Two real surfaces, one short of the threshold of three. If the container
  // or the bare mention were counted, the file would reach three and report.
  const quiet = [
    "import UIKit",
    glass,
    clear,
    "let g = UIGlassContainerEffect()",
    "let x = effect as? UIGlassEffect",
  ].join("\n");
  assert.deepStrictEqual(scanSource(quiet, "Player.swift"), []);
  const exampleOnly = 'let help = "UIGlassEffect() UIGlassEffect() UIGlassEffect()"';
  assert.deepStrictEqual(scanSource(exampleOnly, "Player.swift"), []);
});

test("glass-everywhere counts GlassView from expo-glass-effect (issue #747)", () => {
  const glassLines = (src) =>
    scanSource(src, "HomeScreen.tsx", { kind: "mobile" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line);
  const imp = 'import { GlassView, GlassContainer } from "expo-glass-effect";\n';
  const three = "<GlassView style={s.header} />\n<GlassView style={s.card} />\n<GlassView style={s.tabBar} />\n";
  assert.deepStrictEqual(glassLines(imp + three), [2]);
  // The container is not a surface of its own: two views inside it stay under the bar.
  assert.deepStrictEqual(glassLines(imp + "<GlassContainer>\n  <GlassView style={s.a} />\n  <GlassView style={s.b} />\n</GlassContainer>\n"), []);
  // The import and a TypeScript generic are not surfaces.
  assert.deepStrictEqual(glassLines(imp + "const ref = useRef<GlassView>(null);\n<GlassView style={s.a} />\n<GlassView style={s.b} />\n"), []);
});

test("glass-everywhere counts SwiftUI Material static members (issue #746)", () => {
  const glass = (src) =>
    scanSource(src, "Dashboard.swift", { kind: "mobile" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line);

  const three = [
    "header.background(Material.ultraThin)",
    "card.background(Material.thin, in: RoundedRectangle(cornerRadius: 16))",
    "footer.background(Material.regular)",
  ].join("\n");
  assert.deepStrictEqual(glass(three), [1]);

  const thickAndUltra = [
    "a.background(Material.thick)",
    "b.background(Material.ultraThick)",
    "c.background(Material.thin)",
  ].join("\n");
  assert.deepStrictEqual(glass(thickAndUltra), [1]);

  // Two surfaces stay quiet; Material.bar does not count.
  const withBar = [
    "a.background(Material.ultraThin)",
    "b.background(Material.thin)",
    "c.background(Material.bar)",
    "d.background(Material.bar)",
  ].join("\n");
  assert.deepStrictEqual(glass(withBar), []);

  // Swift string literals containing Material.* names stay quiet.
  const inStrings = [
    'Text("Material.ultraThin")',
    'Text("Material.thin")',
    'Text("Material.regular")',
  ].join("\n");
  assert.deepStrictEqual(glass(inStrings), []);

  // Non-Swift files referencing an unrelated Material.thin property stay quiet.
  const inJs = [
    "const a = Material.ultraThin;",
    "const b = Material.thin;",
    "const c = Material.regular;",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(inJs, "shader.js").filter((f) => f.rule === "glass-everywhere").map((f) => f.line),
    [],
  );
});

test("heavy-weight leaves the weight a font face declares alone", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "heavy-weight").map((f) => f.line);
  const face = '@font-face {\n  font-family: "Roboto";\n  font-weight: 900;\n  src: url(roboto-black.woff2);\n}\n';
  assert.deepStrictEqual(lines(face, "fonts.css"), []);
  assert.deepStrictEqual(lines(`<style>\n${face}</style>\n`, "index.html"), []);
  assert.deepStrictEqual(lines("const styles = css`\n@font-face { src: url(${base}black.woff2); font-weight: 900; }\n`;\n", "fonts.ts"), []);
  assert.deepStrictEqual(lines(`${face}h1 { font-weight: 900; }\n`, "fonts.css"), [6]);
  assert.deepStrictEqual(lines(`h1 { font-weight: 900; }\n${face}`, "fonts.css"), [1]);
});

test("heavy-weight leaves a font face written as a CSS-in-JS object alone", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "heavy-weight").map((f) => f.line);
  // Emotion's Global and Stitches' globalCss take the face as an "@font-face" key, one face or a list.
  const global = '<Global\n  styles={{\n    "@font-face": {\n      fontFamily: "Inter",\n      fontWeight: 900,\n      src: "url(/fonts/inter-black.woff2) format(\'woff2\')",\n    },\n  }}\n/>\n';
  assert.deepStrictEqual(lines(global, "Fonts.tsx"), []);
  assert.deepStrictEqual(lines("globalCss({\n  '@font-face': [\n    { fontFamily: 'Inter', fontWeight: 400 },\n    { fontFamily: 'Inter', fontWeight: '900' },\n  ],\n});\n", "fonts.ts"), []);
  // A face's end is read past braces in its quoted values and template interpolations (review).
  assert.deepStrictEqual(lines('<Global styles={{ "@font-face": { src: "url(/fonts/{variant}.woff2)", fontWeight: 900 } }} />\n', "Fonts.tsx"), []);
  // vanilla-extract declares one with fontFace() or globalFontFace(), imported under any name.
  const ve = 'import { fontFace, globalFontFace as gff, style } from "@vanilla-extract/css";\n';
  assert.deepStrictEqual(lines(`${ve}export const black = fontFace({ src: "url(/inter-black.woff2)", fontWeight: 900 });\n`, "fonts.css.ts"), []);
  assert.deepStrictEqual(lines(`${ve}gff("Inter", { src: "url(/inter-black.woff2)", fontWeight: "900" });\n`, "fonts.css.ts"), []);
  assert.deepStrictEqual(lines(`${ve}fontFace({ src: \`url(\${base}/inter-black.woff2)\`, fontWeight: 900 });\n`, "fonts.css.ts"), []);
  // A local function of the same name is not a font face, so its weight still reports (review).
  assert.deepStrictEqual(lines("const fontFace = (style) => <h1 style={style}>Title</h1>;\nfontFace({ fontWeight: 900 });\n", "Title.tsx"), [2]);
  // So does a parameter of that name that shadows the import (review).
  assert.deepStrictEqual(lines(`${ve}function Title(fontFace) {\n  return fontFace({ fontWeight: 900 });\n}\n`, "Title.tsx"), [3]);
  // A regex literal's escaped parenthesis does not end the face early (review).
  assert.deepStrictEqual(lines(`${ve}fontFace({\n  src: "url(/a.woff2)".replace(/\\)$/, "?v=1)"),\n  fontWeight: 900,\n});\n`, "fonts.css.ts"), []);
  // An opener written inside a string is text, so it does not hide a later weight (review).
  assert.deepStrictEqual(lines(`${ve}const hint = "fontFace(";\nconst title = style({ fontWeight: 900 });\n`, "title.css.ts"), [3]);
  assert.deepStrictEqual(lines(`const hint = '"@font-face": {';\nconst title = { fontWeight: 900 };\n`, "Title.tsx"), [2]);
  // A brace inside an earlier string does not hide the imported helper's call (review).
  assert.deepStrictEqual(lines(`${ve}const suffix = "}";\nfontFace({ fontWeight: 900 });\n`, "fonts.css.ts"), []);
  // A call inside a template's \${...} is code, so it is still a face (review).
  assert.deepStrictEqual(lines(`${ve}const rule = \`font-family: \${fontFace({ fontWeight: 900 })};\`;\n`, "fonts.css.ts"), []);
  // A face whose end cannot be read is left alone instead of hiding the rest of the file (review).
  assert.deepStrictEqual(lines(`${ve}export const black = fontFace({ fontWeight: 900 };\nexport const title = style({ fontWeight: 900 });\n`, "fonts.css.ts"), [2]);
  // A 900 weight on an element is still a choice of weight, next to a face or not.
  assert.deepStrictEqual(lines(`${global}<h1 style={{ fontWeight: 900 }}>Hi</h1>\n`, "Fonts.tsx"), [10]);
  assert.deepStrictEqual(lines('const title = style({ fontWeight: 900 });\n', "title.css.ts"), [1]);
});

test("heavy-weight stays fast on many unclosed CSS-in-JS font faces", () => {
  // Each unclosed opener used to scan to the end of the file again (review).
  const ve = 'import { fontFace } from "@vanilla-extract/css";\n';
  for (const src of [ve + "fontFace(".repeat(15000), '"@font-face": {'.repeat(10000)]) {
    const started = Date.now();
    scanSource(src, "fonts.css.ts", { kind: "web" });
    assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
  }
});

test("heavy-weight does not read a percent sign after font-black", () => {
  const rules = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  // font-black% is not the class; the token ends after the word.
  assert.deepStrictEqual(rules('<h1 className="font-black%">H</h1>\n'), []);
  assert.deepStrictEqual(rules('<h1 className="font-black">H</h1>\n'), ["heavy-weight"]);
  assert.deepStrictEqual(rules('<h1 className="font-[900]">H</h1>\n'), ["heavy-weight"]);
  assert.deepStrictEqual(rules('<h1 className="md:font-black">H</h1>\n'), ["heavy-weight"]);
});

test("a wrapped @apply is read on its second line (issues #1666, #1667)", () => {
  const rules = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  // The directive runs to its semicolon or brace, so a class on the next line counts.
  assert.ok(rules(".dot { @apply animate-pulse\n  delay-75; }\n").includes("decorative-pulse"));
  assert.ok(rules(".btn { @apply outline-none\n  ring-2; }\n").includes("focus-removed"));
  assert.ok(rules(".e { @apply uppercase\n  tracking-widest; }\n").includes("tracked-caps-label"));
  assert.ok(rules(".h { @apply font-black\n  italic; }\n").includes("heavy-weight"));
  assert.deepStrictEqual(rules(":root { --my-font-weight: 900; }\n"), []);
  assert.deepStrictEqual(rules(".h { @apply my-font-black; }\n"), []);
  assert.ok(rules(".b { @apply absolute rounded-full\n  bg-purple-500 blur-3xl; }\n").includes("decorative-blob"));
  assert.ok(rules(".g { @apply bg-gradient-to-r\n  from-purple-500 to-indigo-500; }\n").includes("slop-gradient"));
  // A clean rule stays quiet, and the one-line form still reports.
  assert.deepStrictEqual(rules(".x { color: red; }\n"), []);
  assert.ok(rules(".dot { @apply animate-pulse; }\n").includes("decorative-pulse"));
  // A directive wrapped across lines is read only in a stylesheet: in HTML markup the line still
  // ends it (review).
  assert.deepStrictEqual(scanSource("@apply\nanimate-ping\n", "a.html", { kind: "web" }).map((f) => f.rule), []);
  const styleBlock = "<template><div /></template>\n<style>\n.badge { @apply rounded-full\n  animate-pulse; }\n.btn { @apply rounded-md\n  focus:outline-none; }\n.eyebrow { @apply text-xs\n  uppercase tracking-widest; }\n.dot { @apply absolute\n  h-2 w-2 rounded-full bg-green-500; }\n</style>\n";
  assert.deepStrictEqual(
    scanSource(styleBlock, "A.vue", { kind: "web" }).map((f) => `${f.rule}:${f.line}`).sort(),
    ["decorative-pulse:3", "focus-removed:6", "reduced-motion:3", "status-dot:9", "tracked-caps-label:7"],
  );
  assert.deepStrictEqual(scanSource("<p>@apply uppercase\ntracking-widest</p>\n<p>@apply rounded-full\nh-2 w-2 bg-green-500</p>\n", "a.html", { kind: "web" }), []);
  // The focus replacement capture spans the same directive, so a wrapped ring-2 keeps the focus.
  assert.deepStrictEqual(rules(".btn:focus { @apply\n  outline-none ring-2; }\n"), []);
  assert.ok(rules(".btn:focus { @apply\n  outline-none; }\n").includes("focus-removed"));
});

test("tracked-caps-label ends the tracking class at a token boundary", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  // tracking-widest-x is a different class, not the tracked-caps utility.
  assert.deepStrictEqual(rulesFor('<span className="uppercase tracking-widest-x">New</span>\n'), []);
  assert.deepStrictEqual(rulesFor('<span className="uppercase tracking-widest">New</span>\n'), ["tracked-caps-label"]);
  assert.deepStrictEqual(rulesFor('<span className="uppercase tracking-wide">New</span>\n'), ["tracked-caps-label"]);
});

test("tracked-caps-label does not read a percent sign after a tracking step", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  // tracking-widest% is not the named step; the class ends after the word.
  assert.deepStrictEqual(rulesFor('<span className="uppercase tracking-widest%">New</span>\n'), []);
  assert.deepStrictEqual(rulesFor('<span className="uppercase tracking-widest">New</span>\n'), ["tracked-caps-label"]);
  assert.deepStrictEqual(rulesFor('<span className="uppercase tracking-wide">New</span>\n'), ["tracked-caps-label"]);
});

test("tracked-caps-label does not read a percent sign after the uppercase token", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  // uppercase% is not the uppercase class; the token ends after the word.
  assert.deepStrictEqual(rulesFor('<span className="uppercase% tracking-widest">New</span>\n'), []);
  assert.deepStrictEqual(rulesFor('<span className="uppercase tracking-widest">New</span>\n'), ["tracked-caps-label"]);
});

test("tracked-caps-label reads a prop string spacing", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Text textTransform="uppercase" letterSpacing="0.1em">Features</Text>\n'), ["tracked-caps-label"]);
  assert.deepStrictEqual(rulesFor('<Typography sx={{ textTransform: "uppercase", letterSpacing: 0.9 }}>Features</Typography>\n'), ["tracked-caps-label"]);
  // A small spacing and a label with no uppercase are not the eyebrow.
  assert.deepStrictEqual(rulesFor('<Text textTransform="uppercase" letterSpacing="0.02em">Features</Text>\n'), []);
  assert.deepStrictEqual(rulesFor('<Text textTransform="uppercase" letterSpacing="0.5px">Features</Text>\n'), []);
  assert.deepStrictEqual(rulesFor('<Text letterSpacing="0.1em">Features</Text>\n'), []);
});

test("tracked-caps-label reads Chakra spacing tokens and brace props (issue #1205)", () => {
  const rules = (s) => scanSource(s, "Section.tsx", { kind: "web" }).filter((f) => f.rule === "tracked-caps-label").map((f) => f.rule + ":" + f.line);
  assert.deepStrictEqual(rules('<Text fontSize="sm" fontWeight="semibold" textTransform="uppercase" letterSpacing="wider" color="gray.500">Overview</Text>\n'), ["tracked-caps-label:1"]);
  assert.deepStrictEqual(rules('<Text textTransform={"uppercase"} letterSpacing={"wide"} fontSize={"xs"}>Our story</Text>\n'), ["tracked-caps-label:1"]);
  assert.deepStrictEqual(rules("<Text textTransform={'uppercase'} letterSpacing='widest'>Our story</Text>\n"), ["tracked-caps-label:1"]);
  assert.deepStrictEqual(rules('<Heading size="xs" textTransform="uppercase" letterSpacing="0.1em">Pricing</Heading>\n'), ["tracked-caps-label:1"]);
  assert.deepStrictEqual(rules('<Text sx={{ textTransform: "uppercase", letterSpacing: "wider" }}>Our story</Text>\n'), ["tracked-caps-label:1"]);
  // Uppercase with no spacing, and tight or normal spacing, stay quiet.
  assert.deepStrictEqual(rules('<Text textTransform="uppercase">Overview</Text>\n'), []);
  assert.deepStrictEqual(rules('<Text textTransform="uppercase" letterSpacing="tight">Overview</Text>\n'), []);
  assert.deepStrictEqual(rules('<Text textTransform={"uppercase"} letterSpacing="normal">Overview</Text>\n'), []);
  assert.deepStrictEqual(rules('<Text letterSpacing="tight" fontSize="5xl">Overview</Text>\n'), []);
});

test("tracked-caps-label reads Mantine tt and lts style props", () => {
  const rules = (s) => scanSource(s, "Section.tsx", { kind: "web" }).filter((f) => f.rule === "tracked-caps-label").map((f) => f.rule + ":" + f.line);
  assert.deepStrictEqual(rules('<Text size="xs" fw={700} tt="uppercase" lts="0.1em" c="dimmed">Overview</Text>\n'), ["tracked-caps-label:1"]);
  assert.deepStrictEqual(rules('<Text tt={"uppercase"} lts={"2px"}>Overview</Text>\n'), ["tracked-caps-label:1"]);
  // Uppercase alone, small spacing, and spacing alone stay quiet.
  assert.deepStrictEqual(rules('<Text tt="uppercase">Overview</Text>\n'), []);
  assert.deepStrictEqual(rules('<Text tt="uppercase" lts="0.02em">Overview</Text>\n'), []);
  assert.deepStrictEqual(rules('<Text tt="capitalize" lts="0.1em">Overview</Text>\n'), []);
  assert.deepStrictEqual(rules('<Text lts="0.1em">Overview</Text>\n'), []);
});

test("tracked-caps-label reads uppercase and tracking split across strings of one cn() call (issue #1143)", () => {
  const lines = (src, file = "Section.tsx") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);
  const flagged = [
    '<p className={cn("text-xs font-semibold uppercase", "tracking-widest text-indigo-600")}>Features</p>\n',
    '<p className={clsx("text-sm uppercase", isActive && "tracking-wider")}>Pricing</p>\n',
    '<p className={twMerge("text-sm uppercase", "tracking-[.2em]")}>Pricing</p>\n',
    '<p className={cn("text-xs font-semibold uppercase tracking-widest text-indigo-600")}>Features</p>\n',
    // Tracking first, uppercase in the conditional string.
    '<p className={cn("text-xs tracking-wide", open && "uppercase")}>Pricing</p>\n',
  ];
  for (const src of flagged) assert.deepStrictEqual(lines(src), [1], src);
  // An unquoted `uppercase` key is not an uppercase string: the tracking-only label still reports.
  assert.deepStrictEqual(lines('<p className={cn("tracking-wide", { uppercase: false })}>FEATURES</p>\n'), [1]);
  // A call with many uppercase strings and no tracking stays quiet.
  const many = `<p className={cn(${Array.from({ length: 2000 }, (_, i) => `"uppercase c${i}"`).join(", ")})}>Features</p>\n`;
  assert.deepStrictEqual(lines(many), []);
  // Reports once per call, however many strings carry the classes.
  assert.deepStrictEqual(
    lines('<p className={cn("uppercase tracking-wide", "text-xs uppercase", "tracking-widest")}>Features</p>\n'),
    [1],
  );
  const quiet = [
    '<p className={cn("text-xs font-semibold uppercase", "text-indigo-600")}>Features</p>\n',
    '<p className={cn("text-xs tracking-wide", "text-indigo-600")}>Features, Pricing and more</p>\n',
    // A table header cell, split or not, is not an eyebrow (#500).
    '<th className={cn("text-xs uppercase", "tracking-wider")}>Name</th>\n',
    '<TableHead className={cn("text-xs uppercase", "tracking-wider")}>Name</TableHead>\n',
    // The two classes sit in two separate calls.
    '<p className={cn("uppercase")}>A</p>\n<p className={cn("tracking-wide")}>B</p>\n',
  ];
  for (const src of quiet) assert.deepStrictEqual(lines(src), [], src);
});

test("tracked-caps-label catches leading-dot Tailwind tracking and rem letter-spacing", () => {
  assert.deepStrictEqual(
    scanSource('<p className="uppercase tracking-[.2em]">Features</p>', "Eyebrow.tsx").map((f) => f.rule),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource('<p className="uppercase tracking-[0.2em]">Features</p>', "Eyebrow.tsx").map((f) => f.rule),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource('<p className="uppercase [letter-spacing:0.2em]">Features</p>', "Eyebrow.tsx").map((f) => f.rule),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource('<p className="uppercase md:[letter-spacing:.2em]">Features</p>', "Eyebrow.tsx").map((f) => f.rule),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource('<p className="uppercase [letter-spacing:normal]">Features</p>', "Eyebrow.tsx"),
    [],
  );
  assert.deepStrictEqual(
    scanSource('<p className="uppercase [letter-spacing:-0.02em]">Features</p>', "Eyebrow.tsx"),
    [],
  );

  assert.deepStrictEqual(
    scanSource(".eyebrow { text-transform: uppercase; letter-spacing: 0.12rem; }", "eyebrow.css").map((f) => f.rule),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource(".eyebrow { text-transform: uppercase; letter-spacing: 0.05rem; }", "eyebrow.css").map((f) => f.rule),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource(".eyebrow { text-transform: uppercase; letter-spacing: 0.01rem; }", "eyebrow.css"),
    [],
  );
  for (const step of ["wide", "wider", "widest"]) {
    assert.deepStrictEqual(
      scanSource(`.eyebrow { text-transform: uppercase; letter-spacing: var(--tracking-${step}); }`, "eyebrow.css").map((f) => f.rule),
      ["tracked-caps-label"],
      step,
    );
    assert.deepStrictEqual(
      scanSource(`.eyebrow { text-transform: uppercase; letter-spacing: theme(letterSpacing.${step}); }`, "eyebrow.css").map((f) => f.rule),
      ["tracked-caps-label"],
      step,
    );
    assert.deepStrictEqual(
      scanSource(`.eyebrow { text-transform: uppercase; letter-spacing: theme("letterSpacing.${step}"); }`, "eyebrow.css").map((f) => f.rule),
      ["tracked-caps-label"],
      step,
    );
  }
  for (const quiet of ["var(--tracking-normal)", "var(--tracking-tight)", "var(--my-spacing)"]) {
    assert.deepStrictEqual(
      scanSource(`.eyebrow { text-transform: uppercase; letter-spacing: ${quiet}; }`, "eyebrow.css"),
      [],
      quiet,
    );
  }
});

test("tracked-caps-label reads kebab-case CSS in a CSS-in-JS template", () => {
  const lines = (src, file = "Eyebrow.tsx") => scanSource(src, file)
    .filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);

  // styled-components and Emotion keep the eyebrow's plain CSS in a tagged
  // template, where the .css branch never reads it.
  assert.deepStrictEqual(
    lines("const Eyebrow = styled.span`\n  text-transform: uppercase;\n  letter-spacing: 0.12em;\n`;\n"),
    [2],
  );
  assert.deepStrictEqual(
    lines("const label = css`\n  text-transform: uppercase;\n  letter-spacing: 1px;\n`;\n"),
    [2],
  );
  assert.deepStrictEqual(
    lines("export default () => (<div><style jsx>{`.eyebrow { text-transform: uppercase; letter-spacing: 0.1em; }`}</style></div>);"),
    [1],
  );

  // No spacing, spacing under the CSS threshold, and the spacing of a following
  // template all stay quiet.
  assert.deepStrictEqual(lines("const A = styled.p`\n  text-transform: uppercase;\n`;\n"), []);
  assert.deepStrictEqual(lines("const A = styled.p`\n  text-transform: uppercase;\n  letter-spacing: 0.02em;\n`;\n"), []);
  assert.deepStrictEqual(
    lines("const A = styled.p`\n  text-transform: uppercase;\n`;\nconst B = styled.p`\n  letter-spacing: 0.1em;\n`;\n"),
    [],
  );
  // A React Native style object keeps its bare number and its own threshold.
  assert.deepStrictEqual(
    lines('const s = StyleSheet.create({ eyebrow: { textTransform: "uppercase", letterSpacing: 0.5 } });\n'),
    [],
  );
  assert.deepStrictEqual(lines("const Th = styled.th`\n  text-transform: uppercase;\n  letter-spacing: 0.1em;\n`;\n"), []);
  assert.deepStrictEqual(lines("const s = css`\n  .fields thead th {\n    text-transform: uppercase;\n    letter-spacing: 0.1em;\n  }\n`;\n"), []);
});

test("tracked-caps-label reads quoted JS letter spacing with CSS thresholds (issue #711)", () => {
  const flagged = (source) =>
    scanSource(source, "Dashboard.tsx").filter((f) => f.rule === "tracked-caps-label").length;

  assert.strictEqual(
    flagged('<Typography sx={{ textTransform: "uppercase", letterSpacing: "0.1em" }}>Overview</Typography>'),
    1,
  );
  assert.strictEqual(
    flagged("<span style={{ textTransform: 'uppercase', letterSpacing: '2px' }}>Overview</span>"),
    1,
  );
  assert.strictEqual(
    flagged("<span style={{ textTransform: `uppercase`, letterSpacing: `.1rem` }}>Overview</span>"),
    1,
  );
  assert.strictEqual(
    flagged('<span style={{ textTransform: "uppercase", letterSpacing: "1px" }}>Overview</span>'),
    1,
  );
  assert.strictEqual(
    flagged('<Text style={{ textTransform: "uppercase", letterSpacing: 2 }}>Overview</Text>'),
    1,
  );
  assert.strictEqual(
    flagged('<p style={{ "textTransform": "uppercase", "letterSpacing": "0.2em", "fontSize": 12 }}>Features</p>'),
    1,
  );
  assert.strictEqual(
    flagged("<p style={{ 'textTransform': 'uppercase', 'letterSpacing': '0.2em' }}>Pricing</p>"),
    1,
  );
  assert.strictEqual(
    scanSource('<span :style="{ textTransform: \'uppercase\', letterSpacing: \'0.1em\' }">Overview</span>', "Card.vue").filter((f) => f.rule === "tracked-caps-label").length,
    1,
  );

  for (const spacing of ['"0.01em"', '"normal"', '"-0.02em"', '"0.5px"']) {
    assert.strictEqual(
      flagged(`<span style={{ textTransform: "uppercase", letterSpacing: ${spacing} }}>Overview</span>`),
      0,
      spacing,
    );
  }
  assert.strictEqual(
    flagged('<span style={{ "textTransform": "uppercase", "letterSpacing": "0.01em" }}>Overview</span>'),
    0,
  );
  assert.strictEqual(
    flagged('<span style={{ "textTransform": "none", "letterSpacing": "0.1em" }}>Overview</span>'),
    0,
  );
  assert.strictEqual(
    flagged('<span style={{ textTransform: "none", letterSpacing: "0.1em" }}>Overview</span>'),
    0,
  );
  assert.strictEqual(
    flagged('<Text style={{ textTransform: "uppercase", letterSpacing: 0.5 }}>Overview</Text>'),
    0,
  );
});

test("tracked-caps-label catches Jetpack Compose and Android XML tracked uppercase labels", () => {
  const composeFlagged = scanSource(
    `@Composable
fun SectionLabel() {
    Text(
        text = "OVERVIEW",
        style = MaterialTheme.typography.labelSmall,
        letterSpacing = 1.5.sp,
    )
    Text(text = "Recent activity".uppercase(), letterSpacing = 2.sp)
}`,
    "Section.kt",
  ).filter((f) => f.rule === "tracked-caps-label");
  assert.strictEqual(composeFlagged.length, 2);

  const xmlFlagged = scanSource(
    `<TextView xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:text="Overview"
    android:textAllCaps="true"
    android:letterSpacing="0.15" />`,
    "res/layout/label.xml",
  ).filter((f) => f.rule === "tracked-caps-label");
  assert.strictEqual(xmlFlagged.length, 1);

  // AppCompat and Material widgets write app:textAllCaps (issue #1635).
  const appFlagged = scanSource(
    `<TextView xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:text="@string/features"
    app:textAllCaps="true"
    android:letterSpacing="0.15" />`,
    "res/layout/label_app.xml",
  ).filter((f) => f.rule === "tracked-caps-label");
  assert.strictEqual(appFlagged.length, 1);

  // Near misses stay quiet: caps off, and tracking under 0.05.
  for (const quiet of [
    `<TextView app:textAllCaps="false" android:letterSpacing="0.15" />`,
    `<TextView app:textAllCaps="true" android:letterSpacing="0.02" />`,
  ]) {
    assert.deepStrictEqual(
      scanSource(quiet, "res/layout/quiet.xml").filter((f) => f.rule === "tracked-caps-label"),
      [],
    );
  }

  assert.deepStrictEqual(
    scanSource(
      `Text(text = "OVERVIEW", letterSpacing = 0.5.sp)
Text("FAQ")`,
      "Quiet.kt",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
});

test("tracked-caps-label reads Compose letter spacing written in em (issue #552)", () => {
  const flagged = (source) => scanSource(source, "Header.kt").map((f) => f.rule);

  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 0.1.em)\n'), ["tracked-caps-label"]);
  assert.deepStrictEqual(
    flagged('Text("Recent activity".uppercase(), letterSpacing = 0.1.em)\n'),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    flagged('Text("OVERVIEW", style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.1.em))\n'),
    ["tracked-caps-label"],
  );
  // The sp form keeps its threshold of 1.
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 2.sp)\n'), ["tracked-caps-label"]);

  // Float literals put an f or F before the unit (issue #1631).
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 2f.sp)\n'), ["tracked-caps-label"]);
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 2F.sp)\n'), ["tracked-caps-label"]);
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 0.15f.em)\n'), ["tracked-caps-label"]);

  // Near misses stay quiet: tracking under 0.05em, a label that is not in
  // capitals, and sp under 1.
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 0.02.em)\n'), []);
  assert.deepStrictEqual(flagged('Text("Overview", letterSpacing = 0.1.em)\n'), []);
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 0.5.sp)\n'), []);
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 0.5f.sp)\n'), []);
  assert.deepStrictEqual(flagged('Text("OVERVIEW", letterSpacing = 0.02f.em)\n'), []);
});

test("tracked-caps-label pairs Android style items within the same style (issue #553)", () => {
  const xml = [
    "<resources>",
    '  <style name="AndroidEyebrow">',
    '    <item name="android:textAllCaps">true</item>',
    '    <item name="android:letterSpacing">0.05</item>',
    "  </style>",
    '  <style name="CompatEyebrow">',
    '    <item name="textAllCaps">true</item>',
    '    <item name="android:letterSpacing">0.1</item>',
    "  </style>",
    '  <style name="SplitCaps">',
    '    <item name="android:textAllCaps">true</item>',
    "  </style>",
    '  <style name="SplitSpacing">',
    '    <item name="android:letterSpacing">0.2</item>',
    "  </style>",
    '  <style name="TooTight">',
    '    <item name="android:textAllCaps">true</item>',
    '    <item name="android:letterSpacing">0.01</item>',
    "  </style>",
    '  <style name="NotCaps">',
    '    <item name="android:textAllCaps">false</item>',
    '    <item name="android:letterSpacing">0.2</item>',
    "  </style>",
    '  <style name="NestedMarkup">',
    `    <item name="android:textAllCaps">${" ".repeat(2048)}<b>true</b></item>`,
    '    <item name="android:letterSpacing">0.2</item>',
    "  </style>",
    "</resources>",
  ].join("\n");
  assert.deepStrictEqual(
    scanSource(xml, "styles.xml").filter((f) => f.rule === "tracked-caps-label").map((f) => f.line),
    [3, 7],
  );
});

test("tracked-caps-label catches Flutter tracked uppercase labels", () => {
  const flagged = scanSource(
    `Widget label() => Text('OVERVIEW', style: TextStyle(fontSize: 11, letterSpacing: 1.5, fontWeight: FontWeight.w600));
Widget label2() => Text('Recent activity'.toUpperCase(), style: TextStyle(letterSpacing: 2));`,
    "section.dart",
  ).filter((f) => f.rule === "tracked-caps-label");
  assert.strictEqual(flagged.length, 2);

  assert.deepStrictEqual(
    scanSource(
      `Widget quiet1() => Text('OVERVIEW', style: TextStyle(letterSpacing: 0.5));
Widget quiet2() => Text('FAQ');`,
      "quiet.dart",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
});

test("tracked-caps-label reads the uppercase call on a resource-backed text argument (issue #722)", () => {
  const lines = (src, file) =>
    scanSource(src, file).filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);

  // Compose and Flutter keep the label in a string resource, so the text
  // argument is a call and only the trailing .uppercase() shows the tracking.
  assert.deepStrictEqual(
    lines(
      `Text(
    text = stringResource(R.string.features_eyebrow).uppercase(),
    letterSpacing = 2.sp,
)
`,
      "Features.kt",
    ),
    [3],
  );
  assert.deepStrictEqual(
    lines(
      `Text(text = stringResource(R.string.features_eyebrow).uppercase(Locale.ROOT), letterSpacing = 2.sp)
`,
      "Features.kt",
    ),
    [1],
  );
  assert.deepStrictEqual(
    lines(
      `Text(
  l10n.featuresEyebrow.toUpperCase(),
  style: const TextStyle(letterSpacing: 2, fontSize: 12),
)
`,
      "features.dart",
    ),
    [3],
  );

  // Near misses stay quiet: no uppercase call, or spacing under the threshold.
  assert.deepStrictEqual(
    lines(
      `Text(
    text = stringResource(R.string.title),
    letterSpacing = 2.sp,
)
`,
      "Quiet.kt",
    ),
    [],
  );
  assert.deepStrictEqual(
    lines(
      `Text(
    text = stringResource(R.string.title).uppercase(),
    letterSpacing = 0.5.sp,
)
`,
      "Quiet.kt",
    ),
    [],
  );
});

test("tracked-caps-label catches SwiftUI caps and .uppercased() labels with tracking (issue #551)", () => {
  const findings = (src) => scanSource(src, "Header.swift")
    .filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);

  // The issue's repro: a literal already in capitals, and .uppercased().
  assert.deepStrictEqual(findings('Text("OVERVIEW")\n  .font(.caption)\n  .tracking(2)\n'), [1]);
  assert.deepStrictEqual(findings('Text("Overview".uppercased())\n  .font(.caption)\n  .tracking(2)\n'), [1]);
  assert.deepStrictEqual(findings('Text("OVERVIEW")\n  .font(.caption)\n  .kerning(1.5)\n'), [1]);
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(2)'), [1]);
  // Near misses stay quiet: fewer than three capitals, sentence case, a
  // spacing below 1, and no spacing at all.
  assert.deepStrictEqual(findings('Text("OK").tracking(2)'), []);
  assert.deepStrictEqual(findings('Text("Overview").tracking(2)'), []);
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(0.5)'), []);
  assert.deepStrictEqual(findings('Text("OVERVIEW")'), []);
  assert.deepStrictEqual(findings('Text("OK".uppercased()).tracking(2)'), []);
  assert.deepStrictEqual(findings('Text("OVERVIEW")\n  .tracking(0.5)\n  .kerning(2)\n'), [1]);
  assert.deepStrictEqual(findings('VStack { Text("OVERVIEW"); Text("Details").tracking(2) }\n'), []);
  // The existing .textCase(.uppercase) case still reports once per line,
  // even when the literal is already in capitals.
  assert.deepStrictEqual(findings('Text("Overview")\n  .textCase(.uppercase)\n  .tracking(2)\n'), [2]);
  assert.deepStrictEqual(findings('Text("OVERVIEW").textCase(.uppercase).tracking(2)'), [1]);
  // Text(verbatim:) draws the same label without a localization lookup (issue #1633)
  assert.deepStrictEqual(findings('Text(verbatim: "FEATURES").font(.caption).tracking(2)'), [1]);
  assert.deepStrictEqual(findings('Text(verbatim:"FEATURES")\n  .font(.caption)\n  .kerning(1.5)\n'), [1]);
  assert.deepStrictEqual(findings('Text(verbatim: "Features".uppercased()).tracking(2)'), [1]);
  assert.deepStrictEqual(findings('Text(verbatim: "Features").tracking(2)'), []);
  assert.deepStrictEqual(findings('Text(verbatim: "FEATURES").tracking(0.5)'), []);
});

test("tracked-caps-label keeps SwiftUI spacing to the matched Text only (issue #702)", () => {
  const findings = (src) => scanSource(src, "Header.swift")
    .filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);

  // A sibling view on the same line must not lend its spacing, while the
  // Text's own spacing on that line still counts.
  assert.deepStrictEqual(findings('VStack { Text("OVERVIEW"); Text("x").tracking(2) }'), []);
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(2); Text("x").tracking(2)'), [1]);
  // A modifier argument can span lines; the chain continues after the
  // closing delimiter, and a multiline value below 1 stays quiet.
  assert.deepStrictEqual(findings('Text("OVERVIEW")\n  .tracking(\n    2\n  )\n'), [1]);
  assert.deepStrictEqual(findings('Text("OVERVIEW")\n  .tracking(\n    2\n  )\n  .font(.caption)\n'), [1]);
  assert.deepStrictEqual(findings('Text("OVERVIEW")\n  .tracking(\n    0.5\n  )\n'), []);
  // Every spacing call in the chain counts, not just the first.
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(0.5).kerning(2)'), [1]);
  assert.deepStrictEqual(findings('Text("OVERVIEW").kerning(2).tracking(0.5)'), [1]);
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(0.5).kerning(0.5)'), []);
  // An expression is not its numeric prefix.
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(2 * 0)'), []);
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(2 + 0)'), []);
  assert.deepStrictEqual(findings('Text("OVERVIEW").tracking(2)'), [1]);
});

test("tracked-caps-label checks SwiftUI kerning, tracking and the spacing threshold (issue #571)", () => {
  const findings = (...modifiers) => scanSource(
    ['Text("Overview")', ...modifiers.map((modifier) => `    ${modifier}`)].join("\n"),
    "Section.swift",
    { kind: "mobile" },
  ).filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);

  const uppercase = ".textCase(.uppercase)";
  for (const spacing of [".kerning(1.5)", ".tracking(2)"]) {
    assert.deepStrictEqual(findings(uppercase, spacing), [2], spacing);
    assert.deepStrictEqual(findings(spacing, uppercase), [3], spacing);
  }
  assert.deepStrictEqual(findings(uppercase, ".kerning(0.5)"), []);
  assert.deepStrictEqual(findings(uppercase, ".tracking(0.8)"), []);
  assert.deepStrictEqual(findings(".kerning(2)"), []);
});

test("tracked-caps-label leaves table header cells alone (issue #500)", () => {
  assert.deepStrictEqual(
    scanSource(
      '<thead><tr><th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Name</th></tr></thead>',
      "Table.tsx",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
  assert.deepStrictEqual(
    scanSource(
      '<TableHead className="uppercase tracking-wider">Name</TableHead>',
      "Table.tsx",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
  assert.deepStrictEqual(
    scanSource(
      "th { text-transform: uppercase; letter-spacing: 0.05em; font-size: 12px; }",
      "table.css",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
  assert.deepStrictEqual(
    scanSource(
      "thead th { text-transform: uppercase; letter-spacing: 0.05em; }",
      "table.css",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );

  assert.deepStrictEqual(
    scanSource('<p className="text-xs uppercase tracking-wider">Features</p>', "Eyebrow.tsx").map((f) => f.rule),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource(".eyebrow { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map((f) => f.rule),
    ["tracked-caps-label"],
  );
});

test("tracked-caps-label finds the header tag and selector it belongs to (issue #500)", () => {
  // A comparison inside a th className expression is not the tag start.
  assert.deepStrictEqual(
    scanSource(
      '<th className={n < 1 ? "uppercase tracking-wider" : ""}>Name</th>',
      "Table.tsx",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
  assert.deepStrictEqual(
    scanSource(
      '<th className={n<1 ? "uppercase tracking-wider" : ""}>Name</th>',
      "Table.tsx",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
  // A paragraph class and a string after </th> still report.
  assert.deepStrictEqual(
    scanSource(
      '<th className="uppercase tracking-wider">Name</th>\n<p className="uppercase tracking-wider">Features</p>',
      "Table.tsx",
    ).map((f) => f.rule),
    ["tracked-caps-label"],
  );

  // A <thead> table before the <style> block does not suppress the rule.
  assert.deepStrictEqual(
    scanSource(
      "<table><thead><tr><th>Name</th></tr></thead></table>\n<style>.eyebrow { text-transform: uppercase; letter-spacing: 0.1em; }</style>",
      "page.html",
    ).map((f) => f.rule),
    ["tracked-caps-label"],
  );

  // .thead-label is a class name, not a header element.
  assert.deepStrictEqual(
    scanSource(".thead-label { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource("thead { text-transform: uppercase; letter-spacing: 0.1em; }", "table.css").filter(
      (f) => f.rule === "tracked-caps-label",
    ),
    [],
  );

  // A mixed selector list keeps its eyebrow finding whatever the member order.
  assert.deepStrictEqual(
    scanSource(".eyebrow, th { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource("th, .eyebrow { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource("th, thead th { text-transform: uppercase; letter-spacing: 0.05em; }", "table.css").filter(
      (f) => f.rule === "tracked-caps-label",
    ),
    [],
  );
});

test("tracked-caps-label reads negated and functional selectors (issue #500)", () => {
  // :not(thead) is a negated restriction, not a header cell.
  assert.deepStrictEqual(
    scanSource("div:not(thead) { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
  // A positive thead restriction still excludes.
  assert.deepStrictEqual(
    scanSource("div:is(thead) { text-transform: uppercase; letter-spacing: 0.1em; }", "table.css").filter(
      (f) => f.rule === "tracked-caps-label",
    ),
    [],
  );
  assert.deepStrictEqual(
    scanSource("thead:not(.sticky) { text-transform: uppercase; letter-spacing: 0.1em; }", "table.css").filter(
      (f) => f.rule === "tracked-caps-label",
    ),
    [],
  );

  // :nth-child(2n + 1) stays one compound selector; th .eyebrow still resolves to .eyebrow.
  assert.deepStrictEqual(
    scanSource("th:nth-child(2n + 1) { text-transform: uppercase; letter-spacing: 0.05em; }", "table.css").filter(
      (f) => f.rule === "tracked-caps-label",
    ),
    [],
  );
  assert.deepStrictEqual(
    scanSource("th .eyebrow { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource("td:nth-child(2n + 1) { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
});

test("tracked-caps-label treats TableCell as a header only inside a header (issue #500)", () => {
  // A TableCell inside a thead is a column header, not an eyebrow.
  assert.deepStrictEqual(
    scanSource(
      '<thead><tr><TableCell className="uppercase tracking-wider">Name</TableCell></tr></thead>',
      "Table.tsx",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
  // A TableCell inside a TableHeader component is a column header too.
  assert.deepStrictEqual(
    scanSource(
      '<TableHeader><TableRow><TableCell className="uppercase tracking-wider">Name</TableCell></TableRow></TableHeader>',
      "Table.tsx",
    ).filter((f) => f.rule === "tracked-caps-label"),
    [],
  );
  // A TableCell outside a header context still reports.
  assert.deepStrictEqual(
    scanSource(
      '<tbody><tr><TableCell className="uppercase tracking-wider">Name</TableCell></tr></tbody>',
      "Table.tsx",
    ).map((f) => f.rule),
    ["tracked-caps-label"],
  );

  // :has(thead) is a relational argument, not a header restriction.
  assert.deepStrictEqual(
    scanSource("section:has(thead) > .eyebrow { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
  // Several :not() clauses in one selector are all stripped.
  assert.deepStrictEqual(
    scanSource("div:not(.a):not(.b):not(thead) { text-transform: uppercase; letter-spacing: 0.1em; }", "eyebrow.css").map(
      (f) => f.rule,
    ),
    ["tracked-caps-label"],
  );
  assert.deepStrictEqual(
    scanSource("thead:not(.a):not(.b) { text-transform: uppercase; letter-spacing: 0.05em; }", "table.css").filter(
      (f) => f.rule === "tracked-caps-label",
    ),
    [],
  );
});

test("drawer-nav catches both line.3.horizontal and older line.horizontal.3 SF Symbols", () => {
  assert.deepStrictEqual(
    scanSource('Image(systemName: "line.3.horizontal")', "Menu.swift").map((f) => f.rule),
    ["drawer-nav"],
  );
  assert.deepStrictEqual(
    scanSource('Image(systemName: "line.horizontal.3")', "Menu.swift").map((f) => f.rule),
    ["drawer-nav"],
  );
  assert.deepStrictEqual(
    scanSource("// Use line.horizontal.3 in prose without quotes", "Menu.swift"),
    [],
  );
});

test("drawer-nav reads any Flutter Scaffold drawer widget (issue #1204)", () => {
  const rules = (s) => scanSource(s, "home_screen.dart", { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.rule + ":" + f.line);
  assert.deepStrictEqual(rules("Scaffold(\n drawer: const SideMenu(),\n body: body,\n)\n"), ["drawer-nav:2"]);
  assert.deepStrictEqual(rules("Scaffold(endDrawer: NavigationPanel(), body: body)\n"), ["drawer-nav:1"]);
  assert.deepStrictEqual(rules("Scaffold(drawer: buildMenu(context), body: body)\n"), ["drawer-nav:1"]);
  assert.deepStrictEqual(rules("Scaffold(drawer: const AppDrawer(), body: body)\n"), ["drawer-nav:1"]);
  // drawer: on another call, nested inside the Scaffold, or set to null stays quiet.
  assert.deepStrictEqual(rules("SideMenu(drawer: true)\n"), []);
  assert.deepStrictEqual(rules("Scaffold(body: SideMenu(drawer: true))\n"), []);
  assert.deepStrictEqual(rules("Scaffold(drawer: null, body: body)\n"), []);
});

test("drawer-nav catches every style of the hamburger icon (issue #146)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "drawer-nav").map((f) => f.line);
  for (const icon of ["menu_rounded", "menu_outlined", "menu_sharp"]) {
    assert.deepStrictEqual(lines(`IconButton(icon: const Icon(Icons.${icon}), onPressed: openDrawer)\n`, "header.dart"), [1], icon);
  }
  assert.deepStrictEqual(lines('<Ionicons name="menu-sharp" size={24} />\n', "Header.tsx"), [1]);
  // menu_book is a different icon.
  assert.deepStrictEqual(lines("Icon(Icons.menu_book)\n", "header.dart"), []);
  assert.deepStrictEqual(lines('<Ionicons name="menu-sharp-outline" />\n', "Header.tsx"), []);
});

test("drawer-nav catches Heroicons Bars3Icon, Tabler IconMenu2 and Ionic IonMenu, not dropdown menus or overflow icons", () => {
  const lines = (src, file = "Header.tsx") => scanSource(src, file).filter((f) => f.rule === "drawer-nav").map((f) => [f.line, f.severity]);
  // Issue #204: the repro. The rule reports the first hit in a file.
  const repro = 'import { Bars3Icon } from "react-native-heroicons/outline";\nimport { IconMenu2 } from "@tabler/icons-react-native";\n\nexport function Header() {\n  return <Bars3Icon size={24} />;\n}\n';
  assert.deepStrictEqual(lines(repro), [[1, "noticeable"]]);
  for (const icon of ["Bars3Icon", "Bars3BottomLeftIcon", "IconMenu2", "IonMenu", "IonMenuButton", "ion-menu", "ion-menu-button"]) {
    assert.deepStrictEqual(lines(`<${icon} size={24} />\n`).map(([line]) => line), [1], icon);
  }
  assert.deepStrictEqual(lines('import Menu from "@mui/material/Menu";\n<Menu open={open} />\n'), []);
  assert.deepStrictEqual(lines("<EllipsisVerticalIcon size={24} />\n"), []);
  // Issue #248: Ionic React's IonMenu is reported on the tag, not the import.
  const ionic = 'import { IonMenu, IonContent, IonList, IonItem } from "@ionic/react";\n\nexport function Menu() {\n  return (\n    <IonMenu contentId="main">\n      <IonContent />\n    </IonMenu>\n  );\n}\n';
  assert.deepStrictEqual(lines(ionic, "App.tsx"), [[5, "noticeable"]]);
  assert.deepStrictEqual(lines("<IonTabs>\n  <IonTabBar slot=\"bottom\" />\n</IonTabs>\n"), []);
});

test("drawer-nav catches MUI's and Heroicons' MenuIcon, not a dropdown Menu", () => {
  const lines = (src, file = "TopBar.tsx") => scanSource(src, file, { kind: "universal" }).filter((f) => f.rule === "drawer-nav").map((f) => [f.line, f.severity]);
  // MUI names the AppBar hamburger MenuIcon, from @mui/icons-material/Menu.
  const mui = [
    'import MenuIcon from "@mui/icons-material/Menu";',
    'import { AppBar, IconButton } from "@mui/material";',
    "",
    "export function TopBar({ onOpen }) {",
    "  return (",
    "    <AppBar>",
    '      <IconButton aria-label="Open navigation" onClick={onOpen}>',
    "        <MenuIcon />",
    "      </IconButton>",
    "    </AppBar>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(mui), [[1, "noticeable"]]);
  // Heroicons v1 exported the same name.
  assert.deepStrictEqual(lines('import { MenuIcon } from "@heroicons/react/outline";\n\n<MenuIcon className="h-6 w-6" />\n'), [[1, "noticeable"]]);
  // Reported once per file, as for the other hamburgers.
  assert.deepStrictEqual(lines("<MenuIcon />\n<MenuIcon />\n"), [[1, "noticeable"]]);
  // Near misses stay quiet, and so does the Menu dropdown component.
  for (const name of ["MenuBookIcon", "MenuItemIcon"]) assert.deepStrictEqual(lines(`<${name} />\n`), [], name);
  assert.deepStrictEqual(lines('import { Menu } from "@mui/material/Menu";\n<Menu open={open} />\n'), []);
  assert.deepStrictEqual(lines('import { Menu } from "react-native-paper";\n<Menu visible={visible} />\n'), []);
  assert.deepStrictEqual(scanSource('<Bars2Icon />\n', "a.tsx", { kind: "mobile" }).map((f) => f.rule), []);
  // The other Heroicons hamburger names are the same drawer affordance.
  assert.deepStrictEqual(scanSource('<MenuAlt2Icon />\n', "a.tsx", { kind: "mobile" }).map((f) => f.rule), ["drawer-nav"]);
  assert.deepStrictEqual(scanSource('<HamburgerIcon />\n', "a.tsx", { kind: "mobile" }).map((f) => f.rule), ["drawer-nav"]);
});

test("drawer-nav catches React Native Paper's icon=\"menu\" (issue #226)", () => {
  const lines = (src, file = "Header.tsx") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => [f.line, f.severity]);
  // Issue #226 repro:
  const repro = [
    'import { Appbar } from "react-native-paper";',
    "",
    "export function Header() {",
    "  return (",
    "    <Appbar.Header>",
    '      <Appbar.Action icon="menu" onPress={openDrawer} />',
    "    </Appbar.Header>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [[6, "noticeable"]]);

  assert.deepStrictEqual(lines('<IconButton icon="menu" />\n'), [[1, "noticeable"]]);
  assert.deepStrictEqual(lines("<IconButton icon='menu' />\n"), [[1, "noticeable"]]);
  assert.deepStrictEqual(lines('<Icon name="menu" />\n'), [[1, "noticeable"]]);
  assert.deepStrictEqual(lines("<Icon name='menu' />\n"), [[1, "noticeable"]]);

  // Other Paper icons stay quiet
  assert.deepStrictEqual(lines('<IconButton icon="menu-down" />\n'), []);
  assert.deepStrictEqual(lines('<Appbar.Action icon="dots-vertical" />\n'), []);
});

test("drawer-nav catches Ionic's IonMenuToggle (issue #265)", () => {
  const lines = (src, file = "Header.tsx") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => [f.line, f.severity]);
  // Issue #265 repro:
  const repro = [
    'import { IonMenuToggle, IonButton } from "@ionic/react";',
    "",
    "export function Header() {",
    "  return (",
    "    <IonMenuToggle>",
    "      <IonButton>Menu</IonButton>",
    "    </IonMenuToggle>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [[5, "noticeable"]]);

  // Tag variants
  for (const tag of ["IonMenu", "IonMenuButton", "IonMenuToggle", "ion-menu", "ion-menu-button", "ion-menu-toggle"]) {
    assert.deepStrictEqual(lines(`<${tag} />\n`), [[1, "noticeable"]], tag);
  }

  // Quiet cases: IonTabs and IonTabBar
  assert.deepStrictEqual(lines("<IonTabs>\n  <IonTabBar slot=\"bottom\" />\n</IonTabs>\n"), []);
});

test("drawer-nav catches Quasar's q-drawer and QDrawer, not a tab layout (issue #281)", () => {
  const lines = (src, file = "Layout.vue") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => [f.line, f.severity]);
  // Issue #281 repro:
  const repro = [
    "<template>",
    '  <q-layout view="hHh lpR fFf">',
    '    <q-drawer v-model="leftDrawerOpen" side="left" bordered>',
    "      <q-list>Menu</q-list>",
    "    </q-drawer>",
    "  </q-layout>",
    "</template>",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [[3, "noticeable"]]);

  // Tag variants
  for (const tag of ["q-drawer", "QDrawer"]) {
    assert.deepStrictEqual(lines(`<template>\n  <${tag} v-model="open" />\n</template>\n`), [[2, "noticeable"]], tag);
    assert.deepStrictEqual(lines(`<template>\n  <${tag}>\n    <q-list>Menu</q-list>\n  </${tag}>\n</template>\n`), [[2, "noticeable"]], tag);
  }

  // Quiet cases: a tab layout, and longer tags that start the same way
  const tabs = [
    "<template>",
    '  <q-layout view="hHh lpR fFf">',
    "    <q-footer>",
    '      <q-tabs v-model="tab">',
    '        <q-tab name="home" label="Home" />',
    "      </q-tabs>",
    "    </q-footer>",
    "  </q-layout>",
    "</template>",
  ].join("\n");
  assert.deepStrictEqual(lines(tabs), []);
  assert.deepStrictEqual(lines("<template>\n  <q-drawer-hint />\n  <QDrawerHint />\n</template>\n"), []);

  // The existing drawers keep working
  assert.deepStrictEqual(lines("<ion-menu />\n", "Header.tsx"), [[1, "noticeable"]]);
});

test("keyboard-cover flags a bare TextInput on a screen file, not in a reusable input", () => {
  const rulesFor = (src, file) => scanSource(src, file).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  const bare = 'import { TextInput, View } from "react-native";\n\nexport default function Login() {\n  return (\n    <View>\n      <TextInput placeholder="Email" />\n    </View>\n  );\n}\n';
  assert.deepStrictEqual(rulesFor(bare, "app/login.tsx"), [6]);
  assert.deepStrictEqual(rulesFor(bare, "app/(auth)/login.tsx"), [6]);
  assert.deepStrictEqual(rulesFor(bare, "src/screens/LoginScreen.tsx"), [6]);
  assert.deepStrictEqual(rulesFor(bare, "src/features/auth/LoginScreen.tsx"), [6]);
  assert.deepStrictEqual(rulesFor(bare, "src\\screens\\Login.tsx"), [6]);
  const searchBar = 'import { TextInput, View } from "react-native";\n\nexport function SearchBar({ value, onChange }) {\n  return (\n    <View style={styles.bar}>\n      <TextInput value={value} onChangeText={onChange} placeholder="Search" />\n    </View>\n  );\n}\n';
  assert.deepStrictEqual(rulesFor(searchBar, "components/SearchBar.tsx"), []);
  assert.deepStrictEqual(rulesFor(searchBar, "app/_layout.tsx"), []);
  assert.deepStrictEqual(rulesFor(searchBar, "src/myapp/SearchBar.tsx"), []);
  const scroll = "<ScrollView>\n  <TextInput placeholder=\"Email\" />\n</ScrollView>\n";
  assert.deepStrictEqual(rulesFor(scroll, "components/Form.tsx"), [2]);
  const handled = "<KeyboardAvoidingView behavior=\"padding\">\n  <TextInput placeholder=\"Email\" />\n</KeyboardAvoidingView>\n";
  assert.deepStrictEqual(rulesFor(handled, "app/login.tsx"), []);
});

test("keyboard-cover does not read a TypeScript type argument as a text input", () => {
  const lines = (src, file = "app/login.tsx") => scanSource(src, file).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  assert.deepStrictEqual(lines('const ref = useRef<TextInput>(null);\ntype Handle = Pick<TextInput, "focus">;\n'), []);
  assert.deepStrictEqual(lines('const ref = useRef<TextInput | null>(null);\nreturn <TextInput ref={ref} placeholder="Email" />;\n'), [2]);
  assert.deepStrictEqual(lines('return<TextInput placeholder="Email" />;\n'), [1]);
  assert.deepStrictEqual(lines('return<TextInput></TextInput>;\n'), [1]);
  assert.deepStrictEqual(lines('<Label>Email<TextInput></TextInput></Label>\n'), [1]);
  assert.deepStrictEqual(lines('<Label>\n  Email<TextInput>\n  </TextInput>\n</Label>\n'), [2]);
  assert.deepStrictEqual(lines(`x = cond&&<TextInput${" ".repeat(120)}placeholder="Email" />;\n`), [1]);
  assert.deepStrictEqual(lines('import { Input } from "native-base";\nconst ref = useRef<Input>(null);\n'), []);
});

test("keyboard-cover reads the Android manifest's soft input mode", () => {
  const manifest = (mode) => `<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n  <application>\n    <activity android:name=".Main"${mode ? ` android:windowSoftInputMode="${mode}"` : ""} />\n  </application>\n</manifest>\n`;
  const rulesFor = (mode) => scanSource(manifest(mode), "AndroidManifest.xml", { kind: "mobile" }).map((f) => f.rule);
  // adjustNothing lets the keyboard draw over the field; adjustResize is the mode the rule wants.
  assert.deepStrictEqual(rulesFor("adjustNothing"), ["keyboard-cover"]);
  assert.deepStrictEqual(rulesFor("stateHidden|adjustNothing"), ["keyboard-cover"]);
  assert.deepStrictEqual(rulesFor("adjustPan"), []);
  assert.deepStrictEqual(rulesFor("adjustResize"), []);
  assert.deepStrictEqual(rulesFor(""), []);
});

test("keyboard-cover stays quiet for react-native-avoid-softinput (issue #306)", () => {
  const rulesFor = (src, file = "app/chat.tsx") => scanSource(src, file).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  const screen = (importLine, body) => [
    importLine,
    'import { TextInput, View } from "react-native";',
    "",
    "export default function Chat() {",
    ...(body ? [`  ${body}`] : []),
    "  return (",
    "    <View>",
    '      <TextInput placeholder="Message" />',
    "    </View>",
    "  );",
    "}",
  ].join("\n");
  const avoid = 'import { AvoidSoftInputView } from "react-native-avoid-softinput";';
  // Issue #306 repro: wrapped in AvoidSoftInputView
  const wrapped = [
    'import { TextInput } from "react-native";',
    'import { AvoidSoftInputView } from "react-native-avoid-softinput";',
    "",
    "export default function Chat() {",
    "  return (",
    "    <AvoidSoftInputView>",
    '      <TextInput placeholder="Message" />',
    "    </AvoidSoftInputView>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(wrapped), []);
  // Enabled app-wide through the module-level API
  assert.deepStrictEqual(rulesFor(screen(avoid, "AvoidSoftInput.setEnabled(true);")), []);
  assert.deepStrictEqual(rulesFor(screen(avoid, "AvoidSoftInput.setEnabled(false);")), [8]);
  // Imported but never used: still flagged
  assert.deepStrictEqual(rulesFor(screen(avoid, "")), [7]);
});

test("keyboard-cover stays quiet when a screen calls a keyboard hook (issue #286)", () => {
  const rulesFor = (src, file = "app/chat.tsx") => scanSource(src, file).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  // Issue #286 repro:
  const repro = [
    'import Animated, { useAnimatedKeyboard, useAnimatedStyle } from "react-native-reanimated";',
    'import { TextInput } from "react-native";',
    "",
    "export default function Chat() {",
    "  const keyboard = useAnimatedKeyboard();",
    "  const style = useAnimatedStyle(() => ({ paddingBottom: keyboard.height.value }));",
    "  return (",
    "    <Animated.View style={style}>",
    '      <TextInput placeholder="Message" />',
    "    </Animated.View>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(repro), []);

  // The same screen without the hook is still flagged.
  const bare = repro.replace("  const keyboard = useAnimatedKeyboard();\n", "").replace("keyboard.height.value", "0");
  assert.deepStrictEqual(rulesFor(bare), [8]);

  // react-native-keyboard-controller's hooks
  const screen = (hookLine) => [
    'import { TextInput, View } from "react-native";',
    "",
    "export default function Chat() {",
    `  ${hookLine}`,
    "  return (",
    "    <View>",
    '      <TextInput placeholder="Message" />',
    "    </View>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(screen("useKeyboardHandler({ onMove: (e) => { height.value = e.height; } }, []);")), []);
  assert.deepStrictEqual(rulesFor(screen("const { height } = useReanimatedKeyboardAnimation();")), []);
  assert.deepStrictEqual(rulesFor(screen("const keyboard = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true });")), []);

  // An import that is never called, another hook, or a longer name does not count.
  assert.deepStrictEqual(rulesFor(screen("const insets = useSafeAreaInsets();")), [7]);
  assert.deepStrictEqual(rulesFor('import { useAnimatedKeyboard } from "react-native-reanimated";\n' + screen("const n = 1;")), [8]);
  assert.deepStrictEqual(rulesFor(screen("const k = useAnimatedKeyboardless();")), [7]);
});

test("keyboard-cover flags NativeBase and React Native Elements Input on a screen", () => {
  const rulesFor = (src, file) => scanSource(src, file).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  const nativeBase = [
    'import { Input, VStack } from "native-base";',
    "",
    "export default function Login() {",
    "  return (",
    "    <VStack>",
    '      <Input value={email} onChangeText={setEmail} accessibilityLabel="Email" />',
    "    </VStack>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(nativeBase, "app/login.tsx"), [6]);
  assert.deepStrictEqual(rulesFor(nativeBase, "src/screens/LoginScreen.tsx"), [6]);
  const kit = (pkg) => `import { Input } from "${pkg}";\n\nexport default function Login() {\n  return <Input accessibilityLabel="Email" onChangeText={setEmail} />;\n}\n`;
  assert.deepStrictEqual(rulesFor(kit("@rneui/themed"), "app/login.tsx"), [4]);
  assert.deepStrictEqual(rulesFor(kit("@ui-kitten/components"), "app/login.tsx"), [4]);
  // A keyboard that is already handled stays quiet with a kit Input too.
  const handled = 'import { Input } from "native-base";\nimport { KeyboardAvoidingView } from "react-native";\n\nexport default function Login() {\n  return (\n    <KeyboardAvoidingView behavior="padding">\n      <Input accessibilityLabel="Email" />\n    </KeyboardAvoidingView>\n  );\n}\n';
  assert.deepStrictEqual(rulesFor(handled, "app/login.tsx"), []);
  // shadcn/ui and Ant Design also ship an Input, and theirs never sits under a keyboard.
  const web = 'import { Input } from "@/components/ui/input";\n\nexport default function Login() {\n  return <Input aria-label="Email" />;\n}\n';
  assert.deepStrictEqual(rulesFor(web, "app/login.tsx"), []);
  // The kit import alone is not an input, and a longer tag name is a different component.
  const group = 'import { Input } from "native-base";\n\nexport default function Login() {\n  return <InputGroup accessibilityLabel="Email" />;\n}\n';
  assert.deepStrictEqual(rulesFor(group, "app/login.tsx"), []);
});

test("keyboard-cover flags Tamagui and Gluestack UI Input on a screen (issue #1087)", () => {
  const rulesFor = (src, file) => scanSource(src, file).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  const kit = (pkg) => `import { Input } from "${pkg}";\n\nexport default function Login() {\n  return <Input accessibilityLabel="Email" onChangeText={setEmail} />;\n}\n`;
  for (const pkg of ["tamagui", "@tamagui/input", "@gluestack-ui/themed", "@gluestack-ui/input"]) {
    assert.deepStrictEqual(rulesFor(kit(pkg), "app/login.tsx"), [4], pkg);
  }
  // Gluestack UI puts the text field inside <Input><InputField /></Input>.
  const gluestack = 'import { Input, InputField } from "@gluestack-ui/themed";\n\nexport default function Login() {\n  return (\n    <Input>\n      <InputField placeholder="Email" onChangeText={setEmail} />\n    </Input>\n  );\n}\n';
  assert.deepStrictEqual(rulesFor(gluestack, "app/login.tsx"), [5]);
  // The same screen with the keyboard handled stays quiet.
  const handled = 'import { Input, InputField } from "@gluestack-ui/themed";\nimport { KeyboardAvoidingView } from "react-native";\n\nexport default function Login() {\n  return (\n    <KeyboardAvoidingView behavior="padding">\n      <Input>\n        <InputField placeholder="Email" />\n      </Input>\n    </KeyboardAvoidingView>\n  );\n}\n';
  assert.deepStrictEqual(rulesFor(handled, "app/login.tsx"), []);
});

test("clickable-div flags Angular (click) and Alpine x-on:click handlers", () => {
  const rulesFor = (src) => scanSource(src, "a.html").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<div class="card" (click)="open()">Details</div>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<span (click) = "open()">x</span>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<div class="card" x-on:click="open = true">Details</div>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<div x-on:click.prevent="open = true">x</div>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<div role="button" tabindex="0" (click)="open()">Details</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<div role="button" tabindex="0" x-on:click="open = true">x</div>\n'), []);
  assert.deepStrictEqual(rulesFor('<a href="/x" (click)="track()">x</a>\n'), []);
  assert.deepStrictEqual(rulesFor('<button (click)="open()">x</button>\n'), []);
  assert.deepStrictEqual(rulesFor('<button x-on:click="open = true">x</button>\n'), []);
});

test("clickable-div flags Qwik onClick$ handlers (issue #178)", () => {
  const lines = (src) => scanSource(src, "card.tsx").filter((f) => f.rule === "clickable-div").map((f) => f.line);
  const card = 'export default function Card() {\n  return <div class="card" onClick$={() => open()}>Details</div>;\n}\n';
  assert.deepStrictEqual(lines(card), [2]);
  for (const tag of ["div", "span", "li", "td", "a"]) {
    assert.deepStrictEqual(lines(`<${tag} onClick$={() => open()}>x</${tag}>\n`), [1], tag);
  }
  assert.deepStrictEqual(lines('<img src="/a.png" alt="A" onClick$={() => open()} />\n'), [1]);
  // The exemptions still apply: an anchor with href, or an interactive role and tabIndex.
  assert.deepStrictEqual(lines('<div role="button" tabIndex={0} onClick$={() => open()}>Open</div>\n'), []);
  assert.deepStrictEqual(lines('<a href="/details" onClick$={() => track()}>Details</a>\n'), []);
  assert.deepStrictEqual(lines('<div role="button" onClick$={() => open()}>Open</div>\n'), [1]);
  assert.deepStrictEqual(lines('<button onClick$={() => open()}>Open</button>\n'), []);
});

test("clickable-div flags click handlers on article and section (issue #231)", () => {
  const rulesFor = (src, file = "Plan.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.rule);
  const linesFor = (src, file = "Plan.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.line);

  // Issue #231 repro:
  const repro = [
    "export function Plan() {",
    "  return (",
    '    <article className="card" onClick={() => choose("pro")}>',
    "      Pro plan",
    "    </article>",
    "  );",
    "}",
  ].join("\n");
  assert.deepStrictEqual(linesFor(repro, "Plan.tsx"), [3]);

  // Flagged forms across article and section with various click handlers
  assert.deepStrictEqual(rulesFor('<article onClick={() => choose("pro")}>Pro</article>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<section onClick={() => choose("pro")}>Pro</section>\n'), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<article @click="choose">Pro</article>\n', "Plan.vue"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<section (click)="choose()">Pro</section>\n', "Plan.html"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<article on:click={choose}>Pro</article>\n', "Plan.svelte"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<section onclick="choose()">Pro</section>\n', "Plan.html"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<article onClick$={() => choose("pro")}>Pro</article>\n'), ["clickable-div"]);

  // Quiet cases: no handler, components with Article/Section prefixes, interactive role + tabIndex
  assert.deepStrictEqual(rulesFor('<article className="card">Pro plan</article>\n'), []);
  assert.deepStrictEqual(rulesFor('<section className="card">Pro plan</section>\n'), []);
  assert.deepStrictEqual(rulesFor('<ArticleCard onClick={() => choose("pro")}>Pro</ArticleCard>\n'), []);
  assert.deepStrictEqual(rulesFor('<SectionCard onClick={() => choose("pro")}>Pro</SectionCard>\n'), []);
  assert.deepStrictEqual(rulesFor('<article onClick={() => choose("pro")} role="button" tabIndex={0}>Pro</article>\n'), []);
  assert.deepStrictEqual(rulesFor('<section onClick={() => choose("pro")} role="button" tabIndex={0}>Pro</section>\n'), []);
});

test("clickable-div flags click handlers on headings and paragraphs (issue #264)", () => {
  const rulesFor = (src, file = "a.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.rule);
  const linesFor = (src, file = "a.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.line);

  // Issue #264 repro:
  const repro = [
    "export function Faq({ toggle }) {",
    "  return <h3 onClick={toggle}>Shipping</h3>;",
    "}",
    "export const Note = ({ open }) => <p onClick={open}>Read more</p>;",
  ].join("\n");
  assert.deepStrictEqual(linesFor(repro, "Faq.tsx"), [2, 4]);

  // Flagged forms: h1-h6 and p with various frameworks' click handlers
  for (const tag of ["h1", "h2", "h3", "h4", "h5", "h6", "p"]) {
    assert.deepStrictEqual(rulesFor(`<${tag} onClick={toggle}>Title</${tag}>\n`), ["clickable-div"]);
  }
  assert.deepStrictEqual(rulesFor('<h2 @click="toggle">Title</h2>\n', "Faq.vue"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<p (click)="toggle()">More</p>\n', "Faq.html"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<h4 on:click={toggle}>Title</h4>\n', "Faq.svelte"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<p onclick="toggle()">More</p>\n', "Faq.html"), ["clickable-div"]);
  assert.deepStrictEqual(rulesFor('<h1 onClick$={toggle}>Title</h1>\n'), ["clickable-div"]);

  // Quiet cases: PrimeNG p-button, path, picture, interactive role + tabIndex, and heading/paragraph without click
  assert.deepStrictEqual(rulesFor('<p-button (click)="save()"></p-button>\n', "Faq.html"), []);
  assert.deepStrictEqual(rulesFor('<path onClick={save} />\n'), []);
  assert.deepStrictEqual(rulesFor('<picture onClick={save}><img src="x" alt="x" /></picture>\n'), []);
  assert.deepStrictEqual(rulesFor('<h3 onClick={toggle} role="button" tabIndex={0}>Shipping</h3>\n'), []);
  assert.deepStrictEqual(rulesFor('<p onClick={open} role="button" tabIndex={0}>Read more</p>\n'), []);
  assert.deepStrictEqual(rulesFor('<h3>Shipping</h3>\n'), []);
  assert.deepStrictEqual(rulesFor('<p>Read more</p>\n'), []);
});

test("clickable-div flags click handlers on header, footer and figure (issue #284)", () => {
  const linesFor = (src, file = "a.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.line);

  // Issue #284 repro:
  const repro = [
    "export function Gallery({ open }) {",
    '  return <figure onClick={open}><img src="/a.png" alt="A" /></figure>;',
    "}",
    "export const Panel = ({ toggle }) => <header onClick={toggle}>Details</header>;",
  ].join("\n");
  assert.deepStrictEqual(linesFor(repro, "Gallery.tsx"), [2, 4]);

  // Each tag with the click handler forms the rule reads
  for (const tag of ["header", "footer", "figure"]) {
    assert.deepStrictEqual(linesFor(`<${tag} onClick={toggle}>Details</${tag}>\n`), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} onClick$={toggle}>Details</${tag}>\n`), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} @click="toggle">Details</${tag}>\n`, "Panel.vue"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} v-on:click="toggle">Details</${tag}>\n`, "Panel.vue"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} (click)="toggle()">Details</${tag}>\n`, "panel.component.html"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} on:click={toggle}>Details</${tag}>\n`, "Panel.svelte"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} onclick="toggle()">Details</${tag}>\n`, "panel.html"), [1], tag);

    // An interactive role with a tabIndex keeps it quiet, like a div.
    assert.deepStrictEqual(linesFor(`<${tag} onClick={toggle} role="button" tabIndex={0}>Details</${tag}>\n`), [], tag);
    // Without a click handler there is nothing to report.
    assert.deepStrictEqual(linesFor(`<${tag}>Details</${tag}>\n`), [], tag);
  }

  // Longer custom tags that start the same way, and PascalCase components, stay quiet.
  assert.deepStrictEqual(linesFor("<header-bar onClick={toggle} />\n"), []);
  assert.deepStrictEqual(linesFor('<footer-links (click)="go()"></footer-links>\n', "panel.component.html"), []);
  assert.deepStrictEqual(linesFor("<figure-card onClick={open} />\n"), []);
  assert.deepStrictEqual(linesFor("<Header onClick={toggle} />\n"), []);
  assert.deepStrictEqual(linesFor("<Footer onClick={toggle} />\n"), []);
  assert.deepStrictEqual(linesFor("<Figure onClick={open} />\n"), []);
  // figcaption is its own tag
  assert.deepStrictEqual(linesFor("<figcaption onClick={open}>A</figcaption>\n"), []);
});

test("clickable-div flags click handlers on dl, dt, dd, ul and ol (issue #849)", () => {
  const linesFor = (src, file = "a.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.line);

  // Issue #849 repro:
  const repro = [
    "export const Faq = ({ toggle, pick }) => (",
    "  <>",
    "    <dl>",
    "      <dt onClick={() => toggle(0)}>Can I cancel any time?</dt>",
    "      <dd onClick={() => toggle(0)}>Yes, from Settings.</dd>",
    "    </dl>",
    "    <ul onClick={pick}><li>Monthly</li></ul>",
    "    <ol onClick={pick}><li>Step one</li></ol>",
    "    <ul><li onClick={pick}>Yearly</li></ul>",
    "  </>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(linesFor(repro, "Faq.tsx"), [4, 5, 7, 8, 9]);

  // Each tag with the click handler forms the rule reads
  for (const tag of ["dl", "dt", "dd", "ul", "ol"]) {
    assert.deepStrictEqual(linesFor(`<${tag} onClick={toggle}>Item</${tag}>\n`), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} onClick$={toggle}>Item</${tag}>\n`), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} @click="toggle">Item</${tag}>\n`, "Faq.vue"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} v-on:click="toggle">Item</${tag}>\n`, "Faq.vue"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} x-on:click="toggle">Item</${tag}>\n`, "faq.html"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} (click)="toggle()">Item</${tag}>\n`, "faq.component.html"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} on:click={toggle}>Item</${tag}>\n`, "Faq.svelte"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} wire:click="toggle">Item</${tag}>\n`, "faq.blade.php"), [1], tag);
    assert.deepStrictEqual(linesFor(`<${tag} onclick="toggle()">Item</${tag}>\n`, "faq.html"), [1], tag);

    // An interactive role with a tabIndex keeps it quiet, like li.
    assert.deepStrictEqual(linesFor(`<${tag} onClick={toggle} role="button" tabIndex={0}>Item</${tag}>\n`), [], tag);
    // Without a click handler there is nothing to report.
    assert.deepStrictEqual(linesFor(`<${tag}>Item</${tag}>\n`), [], tag);
  }

  // <details><summary> is the native disclosure and stays quiet.
  assert.deepStrictEqual(linesFor("<details><summary>Can I cancel?</summary>Yes.</details>\n"), []);
  // Longer tags that start the same way, custom elements and PascalCase components stay quiet.
  assert.deepStrictEqual(linesFor("<option onClick={pick}>Monthly</option>\n"), []);
  assert.deepStrictEqual(linesFor("<dialog onClick={close}>Hi</dialog>\n"), []);
  assert.deepStrictEqual(linesFor("<ul-list onClick={pick} />\n"), []);
  assert.deepStrictEqual(linesFor("<List onClick={pick} />\n"), []);
});

test("clickable-div flags onClick on Chakra's HStack, VStack, Center and Text and Mantine's Group (issue #1103)", () => {
  const rules = (src) => scanSource(src, "Row.tsx", { kind: "web" }).map((f) => `${f.rule}:${f.line}`);
  for (const t of ["HStack", "VStack", "Center", "Text", "Group"]) {
    assert.deepStrictEqual(rules(`<${t} onClick={openSettings}>Settings</${t}>\n`), ["clickable-div:1"], t);
  }
  // `as` picks a real control, as for Box and Stack.
  assert.deepStrictEqual(rules('<HStack as="button" onClick={open}>Settings</HStack>\n'), []);
  assert.deepStrictEqual(rules('<Text as="a" href="/plan" onClick={track}>Plan</Text>\n'), []);
  // Names that only start the same way are other components.
  assert.deepStrictEqual(rules("<TextField onClick={go} />\n"), []);
  assert.deepStrictEqual(rules("<GroupAvatar onClick={go} />\n"), []);
  // Existing cases are unchanged.
  assert.deepStrictEqual(rules("<Stack onClick={openSettings}>Settings</Stack>\n"), ["clickable-div:1"]);
  assert.deepStrictEqual(rules('<Box as="button" onClick={openSettings}>Settings</Box>\n'), []);
});

test("clickable-div flags onClick on MUI and Chakra layout components like Box and Stack (issue #713)", () => {
  const linesFor = (src, file = "OrderRow.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.line);

  assert.deepStrictEqual(linesFor('<Box onClick={() => setOpen(true)} sx={{ p: 2 }}>Open details</Box>\n'), [1]);
  assert.deepStrictEqual(linesFor('<Stack direction="row" onClick={select}>Plan</Stack>\n'), [1]);
  assert.deepStrictEqual(linesFor("<Flex onClick={open}>Open</Flex>\n"), [1]);
  assert.deepStrictEqual(linesFor("<Grid onClick={open}>Open</Grid>\n"), [1]);
  assert.deepStrictEqual(linesFor("<Typography onClick={copy}>Copy link</Typography>\n"), [1]);

  // Rendering a real control (MUI component, Chakra as) keeps it quiet.
  assert.deepStrictEqual(linesFor('<Box component="button" onClick={open}>Open</Box>\n'), []);
  // Avatar and Chip render a real control too when MUI is told to (#1026 follow-up).
  assert.deepStrictEqual(linesFor('<Avatar component="button" onClick={open}>AD</Avatar>\n'), []);
  assert.deepStrictEqual(linesFor('<Avatar component={ButtonBase} onClick={open}>AD</Avatar>\n'), []);
  assert.deepStrictEqual(linesFor('<Chip component="button" onClick={open} label="Tag" />\n'), []);
  // A conditional target can render a div, so a leading "button" is not enough.
  assert.deepStrictEqual(linesFor('<Avatar component={"button" === mode ? "button" : "div"} onClick={open}>AD</Avatar>\n'), [1]);
  assert.deepStrictEqual(linesFor('<Chip component={"a" === m ? "a" : "div"} href="/x" onClick={go}>T</Chip>\n'), [1]);
  // The whole value in braces is still a static target.
  assert.deepStrictEqual(linesFor('<Avatar component={"button"} onClick={open}>AD</Avatar>\n'), []);
  // A spread after the target can override it, so the exemption does not hold.
  assert.deepStrictEqual(linesFor('<Avatar component="button" {...props} onClick={open}>AD</Avatar>\n'), [1]);
  assert.deepStrictEqual(linesFor('<Box component="button" {...rest} onClick={open}>Open</Box>\n'), [1]);
  // A spread written before the target does not: the explicit value wins.
  assert.deepStrictEqual(linesFor('<Avatar {...props} component="button" onClick={open}>AD</Avatar>\n'), []);
  assert.deepStrictEqual(linesFor('<Box component="a" href="/plan" onClick={open}>Plan</Box>\n'), []);
  assert.deepStrictEqual(linesFor('<Box as="button" onClick={open}>Open</Box>\n'), []);
  assert.deepStrictEqual(linesFor('<Box as="a" href="/plan" onClick={open}>Plan</Box>\n'), []);
  assert.deepStrictEqual(linesFor("<Box as={Button} onClick={open}>Open</Box>\n"), []);
  assert.deepStrictEqual(linesFor("<Stack component={IconButton} onClick={open} />\n"), []);
  for (const src of [
    '<Box component={Link} to="/plan" onClick={track}>Plan</Box>\n',
    '<Typography component={RouterLink} to="/plan" onClick={track}>Plan</Typography>\n',
    '<Box as={NextLink} href="/plan" onClick={close}>Plan</Box>\n',
    "<Box component={ButtonBase} onClick={open}>Open</Box>\n",
    "<Box component={CardActionArea} onClick={open}>Open</Box>\n",
    "<Box as={motion.button} onClick={open}>Open</Box>\n",
    '<Box component={ "button" } onClick={open}>Open</Box>\n',
  ]) {
    assert.deepStrictEqual(linesFor(src), [], src);
  }
  // Only the element's own, complete component or as value counts.
  assert.deepStrictEqual(linesFor('<Box component={isButton ? Button : "div"} onClick={open}>Open</Box>\n'), [1]);
  assert.deepStrictEqual(linesFor('<Box onClick={open} icon={<Icon as="button" />}>Open</Box>\n'), [1]);
  assert.deepStrictEqual(linesFor('<Box onClick={open} title="as=button">Open</Box>\n'), [1]);
  assert.deepStrictEqual(linesFor('<Box as="a" onClick={open}>Plan</Box>\n'), [1]);
  // An interactive role with a tabIndex keeps it quiet, like a div.
  assert.deepStrictEqual(linesFor('<Box role="button" tabIndex={0} onClick={open}>Open</Box>\n'), []);

  // Near misses: real controls and other names that only start the same way.
  for (const src of [
    "<Button onClick={go}>Go</Button>\n",
    "<IconButton onClick={go} />\n",
    "<ListItemButton onClick={go}>Go</ListItemButton>\n",
    "<CardActionArea onClick={go}>Go</CardActionArea>\n",
    "<BoxPlot onClick={go} />\n",
    "<Boxed onClick={go} />\n",
  ]) {
    assert.deepStrictEqual(linesFor(src), [], src);
  }
});

test("clickable-div flags click handlers on inline text elements like small and strong", () => {
  const lines = (src, file = "ReviewCard.tsx") =>
    scanSource(src, file).filter((f) => f.rule === "clickable-div").map((f) => f.line);

  // A "Show more" or "Reply" written as inline text is a link without a link: the browser
  // does not focus a <small> or a <strong>, so the handler is mouse-only.
  const repro = [
    "export function ReviewCard({ expanded, onToggle }) {",
    "  return (",
    '    <p className="review">',
    "      Ate here twice, still good.",
    '      <small onClick={onToggle}>{expanded ? "Show less" : "Show more"}</small>',
    "      <strong onClick={onToggle}>Reply</strong>",
    "    </p>",
    "  );",
    "}",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [5, 6]);

  for (const tag of ["small", "strong", "em", "b"]) {
    assert.deepStrictEqual(lines(`<${tag} onClick={toggle}>More</${tag}>\n`), [1], tag);
    assert.deepStrictEqual(lines(`<${tag} @click="toggle">More</${tag}>\n`, "More.vue"), [1], tag);
    // An interactive role with a tabIndex keeps it quiet, like a div.
    assert.deepStrictEqual(lines(`<${tag} onClick={toggle} role="button" tabIndex={0}>More</${tag}>\n`), [], tag);
    // Without a click handler there is nothing to report.
    assert.deepStrictEqual(lines(`<${tag}>More</${tag}>\n`), [], tag);
  }

  // Longer custom tags that only start the same way are not inline text.
  for (const tag of ["small-print", "strong-bar", "em-card", "b-chip"]) {
    assert.deepStrictEqual(lines(`<${tag} onClick={toggle} />\n`), [], tag);
  }
  // The other inline text elements are the same unreachable control.
  for (const tag of ["mark", "code", "time", "blockquote", "abbr", "cite", "kbd", "samp", "sub", "sup", "del", "ins"]) {
    assert.deepStrictEqual(scanSource(`<${tag} onClick={go}>x</${tag}>\n`, "a.tsx").map((f) => f.rule), ["clickable-div"], tag);
  }

  // A clickable <Card> or <Paper> renders a div too.
  assert.deepStrictEqual(scanSource('<Card onClick={() => go()}>Open</Card>\n', "a.tsx").map((f) => f.rule), ["clickable-div"]);
  assert.deepStrictEqual(scanSource('<Paper onClick={go}>x</Paper>\n', "a.tsx").map((f) => f.rule), ["clickable-div"]);
  assert.deepStrictEqual(scanSource('<Card className="p-4">x</Card>\n', "a.tsx").map((f) => f.rule), []);
  assert.deepStrictEqual(scanSource('<Card as={Link} onClick={go}>x</Card>\n', "a.tsx").map((f) => f.rule), []);
  assert.deepStrictEqual(scanSource('<Card component={Link} onClick={go}>x</Card>\n', "a.tsx").map((f) => f.rule), []);
  assert.deepStrictEqual(scanSource('<Paper component="button" onClick={go}>x</Paper>\n', "a.tsx").map((f) => f.rule), []);
});

test("clickable-div does not read data-role and data-tabindex as a role and a tab stop (issue #323)", () => {
  const linesFor = (src, file = "Row.tsx") =>
    scanSource(src, file)
      .filter((f) => f.rule === "clickable-div")
      .map((f) => f.line);

  // Issue #323 repro:
  const repro = [
    "export const Row = ({ open }) => (",
    '  <div data-role="button" data-tabindex="0" onClick={open}>Open</div>',
    ");",
  ].join("\n");
  assert.deepStrictEqual(linesFor(repro), [2]);

  // One real attribute next to a look-alike is still only one of the two
  assert.deepStrictEqual(linesFor('<div role="button" data-tabindex="0" onClick={open}>Open</div>\n'), [1]);
  assert.deepStrictEqual(linesFor('<div data-role="button" tabIndex={0} onClick={open}>Open</div>\n'), [1]);
  // Other attributes that only end in role or tabindex
  assert.deepStrictEqual(linesFor('<div data-user-role="button" tabIndex={0} onClick={open}>Open</div>\n'), [1]);
  assert.deepStrictEqual(linesFor('<div role="button" data-row-tabindex="0" onClick={open}>Open</div>\n'), [1]);
  assert.deepStrictEqual(linesFor('<div data-role="button" data-tabindex="0" onclick="open()">Open</div>\n', "row.html"), [1]);
  assert.deepStrictEqual(linesFor('<div data-role="button" data-tabindex="0" @click="open">Open</div>\n', "Row.vue"), [1]);

  // A real role with a real tabIndex stays quiet
  assert.deepStrictEqual(linesFor('<div role="button" tabIndex={0} onClick={open}>Open</div>\n'), []);
  assert.deepStrictEqual(linesFor('<div onClick={open} tabIndex={0} role="button">Open</div>\n'), []);
  assert.deepStrictEqual(linesFor("<div\n  role=\"button\"\n  tabIndex={0}\n  onClick={open}\n>Open</div>\n"), []);
  assert.deepStrictEqual(linesFor('<div role="button" tabindex="0" onclick="open()">Open</div>\n', "row.html"), []);
  assert.deepStrictEqual(linesFor('<div role="button" :tabindex="0" @click="open">Open</div>\n', "Row.vue"), []);
  // Look-alikes next to the real pair do not undo it
  assert.deepStrictEqual(linesFor('<div data-role="row" role="button" data-tabindex="1" tabIndex={0} onClick={open}>Open</div>\n'), []);
});

test("template-theme flags create-vite's #646cff and #535bf2", () => {
  const rulesFor = (src) => scanSource(src, "index.css").map((f) => f.rule).filter((r) => r === "template-theme");
  assert.deepStrictEqual(rulesFor("a {\n  font-weight: 500;\n  color: #646cff;\n}\na:hover {\n  color: #535bf2;\n}\n"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("a:hover { color: #535BF2; }\n"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("a { color: #646CFF; }\n"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("a { color: #646cf0; }\n"), []);
  assert.deepStrictEqual(rulesFor("a { color: #646cffaa; }\n"), []);
});
test("template-theme catches Next.js and Create React App starter leftovers", () => {
  const rulesFor = (src, file = "App.tsx") =>
    scanSource(src, file).map((f) => f.rule).filter((r) => r === "template-theme");

  // Next.js starter copy and default images.
  assert.deepStrictEqual(rulesFor("Get started by editing page.tsx"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor('<Image src="/next.svg" alt="Next.js" />'), ["template-theme"]);
  assert.deepStrictEqual(rulesFor('<Image src={"/next.svg"} alt="Next.js" />'), ["template-theme"]);
  assert.deepStrictEqual(rulesFor('<Image src="/vercel.svg" alt="Vercel" />'), ["template-theme"]);
  assert.deepStrictEqual(rulesFor('<Image src={`/vercel.svg`} alt="Vercel" />'), ["template-theme"]);

  // Other Next.js images should remain quiet.
  assert.deepStrictEqual(rulesFor('<Image src="/custom-logo.svg" alt="Brand" />'), []);

  // Create React App starter leftovers.
  assert.deepStrictEqual(rulesFor("const logo = 'App-logo-spin';"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("Edit <code>src/App.js</code> and save to reload"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor(".App { color: #61dafb; }", "App.css"), ["template-theme"]);

  // The CRA color in logo, icon, and brand files should remain quiet.
  for (const file of ["logo.tsx", "icon.css", "brand.css"]) {
    assert.deepStrictEqual(rulesFor(".logo { color: #61dafb; }", file), []);
  }
});

test("template-theme reads the Vite starter headline", () => {
  const rulesFor = (src, file = "src/App.tsx") => scanSource(src, file, { kind: "web" }).map((f) => f.rule).filter((r) => r === "template-theme");
  assert.deepStrictEqual(rulesFor("<h1>Vite + React</h1>\n"), ["template-theme"]);
  // A page that names the stack in a sentence is not the starter screen.
  assert.deepStrictEqual(rulesFor("<p>Built with Vite + React</p>\n"), []);
  assert.deepStrictEqual(rulesFor(":root { --accent: #646cff; }\n", "a.css"), ["template-theme"]);
  // The Vue CLI welcome component and the Angular 17+ starter palette.
  assert.deepStrictEqual(rulesFor('<HelloWorld msg="Welcome to Your Vue.js App" />\n', "src/App.vue"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor(":root {\n  --bright-blue: oklch(51.01% 0.274 263.83);\n}\n", "src/styles.css"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("<li>Vite + React</li>\n"), []);
  assert.deepStrictEqual(rulesFor(":root { --brand: #ff5d01; --bright-blue: oklch(0.62 0.19 255); }\n", "a.css"), []);
});

test("template-theme catches Nuxt and SvelteKit starter leftovers (issue #397)", () => {
  const rulesFor = (src, file) => scanSource(src, file).map((f) => f.rule).filter((r) => r === "template-theme");

  // Nuxt's welcome screen, from `npx nuxi init`.
  assert.deepStrictEqual(rulesFor("<template>\n  <div>\n    <NuxtWelcome />\n  </div>\n</template>\n", "app.vue"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor("<template>\n  <nuxt-welcome />\n</template>\n", "app.vue"), ["template-theme"]);

  // SvelteKit's demo theme property.
  assert.deepStrictEqual(rulesFor(":root {\n  --color-theme-1: #ff3e00;\n  --color-theme-2: #4075a6;\n}\n", "app.css"), ["template-theme"]);

  // Angular CLI's starter page: the headline and the --red-to-pink-to-purple-* variables.
  assert.deepStrictEqual(rulesFor('<div class="content" role="main">\n  <h1>Hello, {{ title }}</h1>\n  <p>Congratulations! Your app is running. 🎉</p>\n</div>\n', "app.component.html"), ["template-theme"]);
  assert.deepStrictEqual(rulesFor(":root {\n  --red-to-pink-to-purple-vertical-gradient: linear-gradient(180deg, #ff0000 0%, #ff00ff 100%);\n}\n", "app.component.css"), ["template-theme"]);

  // Svelte's orange on its own, a brand variable of the same shape, and a component that only starts with the name, stay quiet.
  assert.deepStrictEqual(rulesFor(".badge { color: #ff3e00; }\n", "app.css"), []);
  assert.deepStrictEqual(rulesFor(":root { --brand-purple: #7c3aed; }\n", "brand.css"), []);
  assert.deepStrictEqual(rulesFor("<template>\n  <NuxtWelcomeBanner />\n</template>\n", "app.vue"), []);
  assert.deepStrictEqual(rulesFor("<template>\n  <nuxt-welcome-banner />\n</template>\n", "app.vue"), []);
});

test("template-theme catches Expo tabs template #2f95dc tint (issue #787)", () => {
  const hits = (src, file = "constants/Colors.ts") =>
    scanSource(src, file, { kind: "mobile" })
      .filter((f) => f.rule === "template-theme")
      .map((f) => f.line);

  assert.deepStrictEqual(hits('const tintColorLight = "#2f95dc";\nconst tintColorDark = "#fff";\n', "constants/Colors.ts"), [1]);
  assert.deepStrictEqual(hits("const tintColorLight = '#2F95DC';\n", "constants/Colors.js"), [1]);
  // Still one finding per file when multiple template tints appear.
  assert.deepStrictEqual(hits('const a = "#2f95dc";\nconst b = "#0a7ea4";\n', "constants/Colors.ts"), [1]);
  // Near miss: longer hex starting with #2f95dc stays quiet.
  assert.deepStrictEqual(hits('const tintColorLight = "#2f95dc1";\n', "constants/Colors.ts"), []);
});

test("slop-gradient reads rgb() and hsl() stops", () => {
  const rulesFor = (src) => scanSource(src, "a.css").map((f) => f.rule).filter((r) => r === "slop-gradient");
  const flagged = [
    ".a { background: linear-gradient(rgb(124, 58, 237), rgb(219, 39, 119)); }\n",
    ".a { background: linear-gradient(to right, rgba(124, 58, 237, 0.8), #0ea5e9); }\n",
    ".a { background: linear-gradient(rgb(124 58 237 / 50%), white); }\n",
    ".a { background: linear-gradient(rgb(48.6% 22.7% 92.9%), white); }\n",
    ".a { background: linear-gradient(hsl(262, 83%, 58%), white); }\n",
    ".a { background: radial-gradient(hsla(262deg 83% 58% / 0.5), white); }\n",
  ];
  for (const src of flagged) assert.deepStrictEqual(rulesFor(src), ["slop-gradient"], src);
  const quiet = [
    ".a { background: linear-gradient(rgb(14, 165, 233), rgb(34, 197, 94)); }\n",
    ".a { background: linear-gradient(hsl(199 89% 48%), hsl(142 71% 45%)); }\n",
    ".a { background: linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255)); }\n",
  ];
  for (const src of quiet) assert.deepStrictEqual(rulesFor(src), [], src);
});

test("slop-gradient reads Flutter Color.fromARGB and Color.fromRGBO stops (issue #161)", () => {
  const rulesFor = (src) => scanSource(src, "hero.dart").map((f) => f.rule).filter((r) => r === "slop-gradient");
  const gradient = (stops) => `Container(decoration: BoxDecoration(gradient: LinearGradient(colors: [${stops}])))\n`;
  const flagged = [
    "Color.fromARGB(255, 124, 58, 237), Color.fromARGB(255, 219, 39, 119)",
    "Color.fromRGBO(124, 58, 237, 1), Color.fromRGBO(219, 39, 119, 1)",
    "const Color.fromRGBO(124, 58, 237, 0.8), Colors.white",
    // Hex literals for the channels, and a trailing comma.
    "Color.fromARGB(0xFF, 0x7C, 0x3A, 0xED,), Colors.white",
    "Color.fromARGB(\n      255,\n      124,\n      58,\n      237,\n    ), Colors.white",
    // The alpha or opacity can be any expression; only the channels are read.
    "Color.fromRGBO(124, 58, 237, animation.value.clamp(0.0, 1.0)), Colors.white",
    "Color.fromARGB((255 * t).round(), 124, 58, 237), Colors.white",
  ];
  for (const stops of flagged) assert.deepStrictEqual(rulesFor(gradient(stops)), ["slop-gradient"], stops);
  const quiet = [
    "Color.fromARGB(255, 14, 165, 233), Color.fromARGB(255, 34, 197, 94)",
    "Color.fromRGBO(14, 165, 233, 1), Color.fromRGBO(34, 197, 94, 1)",
    // 255 here is the alpha, not a channel: (0, 0, 0) is black.
    "Color.fromARGB(255, 0, 0, 0), Color.fromARGB(255, 255, 255, 255)",
    // A channel that is not a literal cannot be read.
    "Color.fromARGB(255, r, g, b), Color.fromRGBO(red, 58, 237, 1)",
    "Color.fromRGBO(shade(124), 58, 237, 1), Colors.white",
    // Flutter keeps the low eight bits of a channel: 256 is 0, so this is (0, 58, 237), a blue.
    "Color.fromARGB(255, 256, 58, 237), Colors.white",
  ];
  for (const stops of quiet) assert.deepStrictEqual(rulesFor(gradient(stops)), [], stops);
});

test("slop-gradient reads Flutter accent colors like Colors.purpleAccent (issue #172)", () => {
  const rulesFor = (src) => scanSource(src, "hero.dart").map((f) => f.rule).filter((r) => r === "slop-gradient");
  const gradient = (stops) => `Container(decoration: BoxDecoration(gradient: LinearGradient(colors: [${stops}])))\n`;
  const flagged = [
    "Colors.purpleAccent, Colors.pinkAccent",
    "Colors.deepPurpleAccent, Colors.pinkAccent",
    "Colors.indigoAccent, Colors.white",
    "Colors.purpleAccent.shade200, Colors.pinkAccent.shade400",
    "Colors.deepPurpleAccent.shade100, Colors.white",
  ];
  for (const stops of flagged) assert.deepStrictEqual(rulesFor(gradient(stops)), ["slop-gradient"], stops);

  const quiet = [
    "Colors.tealAccent, Colors.lightBlueAccent",
    "Colors.greenAccent, Colors.cyanAccent",
    "Colors.orangeAccent, Colors.yellowAccent",
  ];
  for (const stops of quiet) assert.deepStrictEqual(rulesFor(gradient(stops)), [], stops);
});

test("slop-gradient reads SwiftUI Color(red:green:blue:) stops (issue #162)", () => {
  const rulesFor = (src) => scanSource(src, "Hero.swift").map((f) => f.rule).filter((r) => r === "slop-gradient");
  const gradient = (stops) => `LinearGradient(colors: [${stops}], startPoint: .leading, endPoint: .trailing)\n`;
  const flagged = [
    "Color(red: 0.49, green: 0.23, blue: 0.93), Color(red: 0.86, green: 0.15, blue: 0.47)",
    "Color(red: 0.49, green: 0.23, blue: 0.93, opacity: 0.8), .white",
    "Color(.sRGB, red: 0.49, green: 0.23, blue: 0.93, opacity: 1), .white",
    // Components written as a fraction of 255.
    "Color(red: 124 / 255, green: 58 / 255, blue: 237 / 255), .white",
    "Color(red: 124.0/255.0, green: 58.0/255.0, blue: 237.0/255.0), .white",
    // Swift also accepts an exponent.
    "Color(red: 4.9e-1, green: 2.3e-1, blue: 9.3e-1), .white",
    "Color(\n      red: 0.49,\n      green: 0.23,\n      blue: 0.93\n    ), .white",
  ];
  for (const stops of flagged) assert.deepStrictEqual(rulesFor(gradient(stops)), ["slop-gradient"], stops);
  const quiet = [
    "Color(red: 0.05, green: 0.65, blue: 0.91), Color(red: 0.13, green: 0.77, blue: 0.37)",
    "Color(red: 14 / 255, green: 165 / 255, blue: 233 / 255), Color(red: 34 / 255, green: 197 / 255, blue: 94 / 255)",
    "Color(red: 0, green: 0, blue: 0), Color(red: 1, green: 1, blue: 1)",
    // A component that is not a number cannot be read.
    "Color(red: r, green: g, blue: b), Color(red: tint.r, green: 0.23, blue: 0.93)",
  ];
  for (const stops of quiet) assert.deepStrictEqual(rulesFor(gradient(stops)), [], stops);
});

test("glow-shadow checks each box-shadow layer independently so a neutral layer does not hide a colored glow", () => {
  const rulesFor = (src, file = "a.css") => scanSource(src, file).filter((f) => f.rule === "glow-shadow").map((f) => f.rule);
  const flagged = [
    [".card { box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15), 0 0 24px rgba(124, 58, 237, 0.5); }\n", "a.css"],
    [".card { box-shadow: 0 1px 2px #000, 0 0 20px #7c3aed; }\n", "a.css"],
    [".card { box-shadow: 0 1px 2px black, 0 0 20px purple; }\n", "a.css"],
    [".card { box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 2px 4px rgba(0, 0, 0, 0.2), 0 0 28px rgb(139 92 246 / 0.5); }\n", "a.css"],
    ['<div className="shadow-[0_1px_2px_rgba(0,0,0,0.2),0_0_40px_#7c3aed]">x</div>\n', "a.tsx"],
    ['<div className="shadow-[0_1px_2px_rgba(0,0,0,0.2),0_0_40px_rgba(124,58,237,0.5)]">x</div>\n', "a.tsx"],
  ];
  for (const [src, file] of flagged) assert.deepStrictEqual(rulesFor(src, file), ["glow-shadow"], src);
  const quiet = [
    [".card { box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2), 0 4px 12px rgba(0, 0, 0, 0.1); }\n", "a.css"],
    [".card { box-shadow: inset 2px 0 0 #e0763f, 0 1px 2px rgba(0, 0, 0, 0.2); }\n", "a.css"],
    [".card { box-shadow: 0 1px 2px black, 0 4px 12px #00000040; }\n", "a.css"],
    ['<div className="shadow-[0_1px_2px_rgba(0,0,0,0.2),0_2px_8px_rgba(128,128,128,0.3)]">x</div>\n', "a.tsx"],
  ];
  for (const [src, file] of quiet) assert.deepStrictEqual(rulesFor(src, file), [], src);
});

test("glow-shadow flags colored text-shadow, filter drop-shadow() and React Native textShadowColor, not neutral ones", () => {
  const glowLines = (src, file = "a.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  // Issue #199: a colored drop-shadow() in filter, also after another filter function.
  assert.deepStrictEqual(glowLines(".logo {\n  filter: drop-shadow(0 0 20px #7c3aed);\n}\n"), [2]);
  assert.deepStrictEqual(glowLines(".logo { filter: brightness(1.1) drop-shadow(0 0 12px rgb(124 58 237 / 0.6)); }\n"), [1]);
  assert.deepStrictEqual(glowLines(".logo { filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.2)); }\n"), []);
  // Issue #200: a colored text-shadow, also when only one layer is colored.
  assert.deepStrictEqual(glowLines(".title {\n  text-shadow: 0 0 20px #7c3aed;\n}\n"), [2]);
  assert.deepStrictEqual(glowLines(".title { text-shadow: 0 1px 2px #000, 0 0 16px #7c3aed; }\n"), [1]);
  assert.deepStrictEqual(glowLines(".title { text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); }\n"), []);
  // Issue #201: React Native textShadowColor, next to the existing shadowColor case.
  const rn = 'import { StyleSheet } from "react-native";\n\nconst styles = StyleSheet.create({\n  title: { textShadowColor: "#7C3AED", textShadowRadius: 12 },\n});\n';
  assert.deepStrictEqual(glowLines(rn, "Title.tsx"), [4]);
  assert.deepStrictEqual(glowLines('const s = { textShadowColor: "rgba(0, 0, 0, 0.3)" };\n', "a.tsx"), []);
  assert.deepStrictEqual(glowLines('const s = { textShadowColor: "#000" };\n', "a.tsx"), []);
  assert.deepStrictEqual(glowLines('const s = { shadowColor: "#7C3AED", shadowRadius: 12 };\n', "a.tsx"), [1]);
});

test("slop-gradient reads UIKit system colors like .systemPurple and .systemPink", () => {
  const rulesFor = (src) => scanSource(src, "Hero.swift").map((f) => f.rule).filter((r) => r === "slop-gradient");
  const gradient = (stops) => `LinearGradient(colors: [${stops}], startPoint: .leading, endPoint: .trailing)\n`;
  const flagged = [
    "Color(.systemPurple), Color(.systemPink)",
    "Color(uiColor: .systemIndigo), Color(uiColor: .systemPink)",
    "UIColor.systemPurple, UIColor.systemPink",
    ".systemPurple, .systemPink",
    ".systemIndigo, .white",
  ];
  for (const stops of flagged) assert.deepStrictEqual(rulesFor(gradient(stops)), ["slop-gradient"], stops);

  const quiet = [
    "Color(.systemTeal), Color(.systemBlue)",
    "Color(uiColor: .systemTeal), Color(uiColor: .systemBlue)",
    "UIColor.systemGreen, UIColor.systemBlue",
  ];
  for (const stops of quiet) assert.deepStrictEqual(rulesFor(gradient(stops)), [], stops);
});

test("slop-gradient reads Compose Color(red = ..., green = ..., blue = ...) stops (issue #174)", () => {
  const rulesFor = (src) => scanSource(src, "Hero.kt").map((f) => f.rule).filter((r) => r === "slop-gradient");
  const gradient = (stops) => `Box(Modifier.background(Brush.linearGradient(listOf(${stops}))))\n`;
  const flagged = [
    "Color(red = 124, green = 58, blue = 237), Color(red = 219, green = 39, blue = 119)",
    "Color(red = 0.49f, green = 0.23f, blue = 0.93f), Color(red = 0.86f, green = 0.15f, blue = 0.47f)",
    "Color(red = 124, green = 58, blue = 237, alpha = 255), Color.White",
    "Color(red = 0.49f, green = 0.23f, blue = 0.93f, alpha = 0.8f), Color.White",
    // Trailing comma
    "Color(red = 124, green = 58, blue = 237,), Color.White",
    // Multiline
    "Color(\n      red = 124,\n      green = 58,\n      blue = 237\n    ), Color.White",
  ];
  for (const stops of flagged) assert.deepStrictEqual(rulesFor(gradient(stops)), ["slop-gradient"], stops);

  const quiet = [
    "Color(red = 14, green = 165, blue = 233), Color(red = 34, green = 197, blue = 94)",
    "Color(red = 0.05f, green = 0.65f, blue = 0.91f), Color(red = 0.13f, green = 0.77f, blue = 0.37f)",
    "Color(red = 0, green = 0, blue = 0), Color(red = 255, green = 255, blue = 255)",
    // A component that is a variable cannot be read.
    "Color(red = r, green = g, blue = b), Color(red = redVar, green = 58, blue = 237)",
  ];
  for (const stops of quiet) assert.deepStrictEqual(rulesFor(gradient(stops)), [], stops);
});

test('hover-scale flags "&:hover" and ":hover" in JS style objects (issue #236)', () => {
  const rulesFor = (src, file = "Feature.tsx") =>
    scanSource(src, file, { kind: "web" })
      .filter((f) => f.rule === "hover-scale")
      .map((f) => f.rule);

  const repro = [
    'import Card from "@mui/material/Card";',
    "",
    "export function Feature() {",
    "  return (",
    '    <Card sx={{ "&:hover": { transform: "scale(1.05)" } }}>',
    "      Fast",
    "    </Card>",
    "  );",
    "}",
    "",
    "export function Lift() {",
    '  return <Card sx={{ "&:hover": { transform: "translateY(-4px)" } }}>Lift</Card>;',
    "}",
  ].join("\n");

  assert.deepStrictEqual(
    scanSource(repro, "Feature.tsx", { kind: "web" })
      .filter((f) => f.rule === "hover-scale")
      .map((f) => [f.rule, f.line]),
    [["hover-scale", 5], ["hover-scale", 12]]
  );

  // Quoted '&:hover', ":hover", ':hover' variants
  assert.deepStrictEqual(rulesFor('<div sx={{ \'&:hover\': { transform: "scale(1.05)" } }} />\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div sx={{ ":hover": { transform: "scale(1.05)" } }} />\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div sx={{ \':hover\': { transform: "scale(1.05)" } }} />\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<Card sx={{ "&:hover": { transform: "scale(12)" } }} />\n'), ["hover-scale"]);

  // translate() lift variants
  assert.deepStrictEqual(rulesFor('<div sx={{ "&:hover": { transform: "translate(0, -4px)" } }} />\n'), ["hover-scale"]);
  assert.deepStrictEqual(rulesFor('<div sx={{ "&:hover": { transform: "translate3d(0, -4px, 0)" } }} />\n'), ["hover-scale"]);

  // Quiet cases
  assert.deepStrictEqual(rulesFor('<div sx={{ "&:hover": { transform: "scale(1.01)" } }} />\n'), []);
  assert.deepStrictEqual(rulesFor('<div sx={{ "&:active": { transform: "scale(0.98)" } }} />\n'), []);
  assert.deepStrictEqual(rulesFor('<div sx={{ "&:hover": { transform: "translateY(2px)" } }} />\n'), []);
  assert.deepStrictEqual(rulesFor('<div sx={{ "&:hover": { backgroundColor: "#eee" } }} />\n'), []);
});

test("glow-shadow flags Flutter text Shadow(color: ...), not neutral ones (issue #230)", () => {
  const glowLines = (src, file = "title.dart") => scanSource(src, file).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  // Issue #230 repro:
  const repro = [
    "import 'package:flutter/material.dart';",
    "",
    "const title = Text(",
    "  'Pro',",
    "  style: TextStyle(",
    "    shadows: [Shadow(color: Colors.purple, blurRadius: 20)],",
    "  ),",
    ");",
  ].join("\n");
  assert.deepStrictEqual(glowLines(repro, "title.dart"), [6]);

  // Colored Shadow and BoxShadow
  assert.deepStrictEqual(glowLines("const s = Shadow(color: Colors.purple, blurRadius: 20);\n"), [1]);
  assert.deepStrictEqual(glowLines("const s = BoxShadow(color: Colors.purple, blurRadius: 20);\n"), [1]);
  assert.deepStrictEqual(glowLines("const s = Shadow(color: Color(0xFF7C3AED), blurRadius: 16);\n"), [1]);

  // Neutral cases stay quiet
  assert.deepStrictEqual(glowLines("const s = Shadow(color: Colors.black26, blurRadius: 4);\n"), []);
  assert.deepStrictEqual(glowLines("const s = Shadow(color: Color(0x42000000));\n"), []);
  assert.deepStrictEqual(glowLines("const s = BoxShadow(color: Colors.black54, blurRadius: 4);\n"), []);
});

test("glow-shadow reads the color, not a shadow-named alpha argument (issue #977)", () => {
  const glowLines = (src) => scanSource(src, "lib/glow.dart", { kind: "mobile" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  for (const src of [
    "BoxShadow(color: Colors.purple.withOpacity(shadowOpacity), blurRadius: 24)\n",
    "BoxShadow(color: Colors.purple.withValues(alpha: shadowAlpha), blurRadius: 24)\n",
    "BoxShadow(color: Colors.purple.withAlpha(shadowAlpha), blurRadius: 24)\n",
    "BoxShadow(color: Colors.purple.withOpacity(0.6), blurRadius: 24)\n",
  ]) assert.deepStrictEqual(glowLines(src), [1], src);
  for (const src of [
    "BoxShadow(color: Colors.black.withOpacity(shadowOpacity), blurRadius: 24)\n",
    "BoxShadow(color: Colors.grey.withOpacity(shadowOpacity), blurRadius: 24)\n",
    "BoxShadow(color: Theme.of(context).shadowColor, blurRadius: 24)\n",
    "BoxShadow(color: Theme.of(context).shadowColor.withOpacity(0.2), blurRadius: 24)\n",
  ]) assert.deepStrictEqual(glowLines(src), [], src);
});

test("glow-shadow catches Flutter accent colors and lightBlue swatches (issue #835)", () => {
  const glowLines = (src) => scanSource(src, "lib/pro_card.dart", { kind: "mobile" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  for (const src of [
    "BoxShadow(color: Colors.cyanAccent.withOpacity(0.6), blurRadius: 24)\n",
    "BoxShadow(color: Colors.purpleAccent, blurRadius: 24)\n",
    "BoxShadow(color: Colors.deepPurpleAccent.withValues(alpha: 0.5), blurRadius: 30)\n",
    "BoxShadow(color: Colors.indigoAccent.withAlpha(128), blurRadius: 20)\n",
    "BoxShadow(color: Colors.blueAccent, blurRadius: 20)\n",
    "BoxShadow(color: Colors.tealAccent, blurRadius: 20)\n",
    "Shadow(color: Colors.pinkAccent, blurRadius: 16)\n",
    "BoxShadow(color: Colors.lightBlue.withOpacity(0.5), blurRadius: 20)\n",
    "BoxShadow(color: Colors.lightBlueAccent, blurRadius: 20)\n",
    "BoxShadow(blurRadius: 24, color: Colors.cyanAccent.withOpacity(0.6))\n",
  ]) assert.deepStrictEqual(glowLines(src), [1], src);
  for (const src of [
    "BoxShadow(color: Colors.greenAccent, blurRadius: 24)\n",
    "BoxShadow(color: Colors.amberAccent, blurRadius: 24)\n",
    "BoxShadow(color: Colors.redAccent, blurRadius: 24)\n",
    "BoxShadow(color: Colors.black26, blurRadius: 8)\n",
  ]) assert.deepStrictEqual(glowLines(src), [], src);
  // Preserve systemAccent CSS var detection.
  assert.deepStrictEqual(
    scanSource(".card { box-shadow: 0 0 20px var(--systemAccent); }\n", "card.css").filter((f) => f.rule === "glow-shadow").map((f) => f.line),
    [1],
  );
});

test("glow-shadow reads a Flutter BoxShadow or Shadow color: after other arguments (issue #725)", () => {
  const glowLines = (src) => scanSource(src, "card.dart").filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  assert.deepStrictEqual(glowLines("BoxDecoration(\n  boxShadow: [\n    BoxShadow(\n      blurRadius: 24,\n      offset: const Offset(0, 8),\n      color: Colors.purple.withOpacity(0.4),\n    ),\n  ],\n)\n"), [3]);
  assert.deepStrictEqual(glowLines("TextStyle(shadows: [Shadow(blurRadius: 12, color: Colors.cyan)])\n"), [1]);
  assert.deepStrictEqual(glowLines("BoxShadow(blurRadius: 8,\n  color: Color(0xFF7C3AED).withOpacity(0.5))\n"), [1]);
  // The first-argument form is still reported once.
  assert.deepStrictEqual(glowLines("BoxShadow(color: Colors.purple.withOpacity(0.4), blurRadius: 24)\n"), [1]);
  // Near misses stay quiet.
  assert.deepStrictEqual(glowLines("BoxShadow(blurRadius: 24, color: Colors.black26)\n"), []);
  assert.deepStrictEqual(glowLines("BoxShadow(offset: const Offset(0, 4), color: Colors.black.withOpacity(0.1))\n"), []);
  assert.deepStrictEqual(glowLines("BoxShadow(blurRadius: 8, color: Theme.of(context).shadowColor)\n"), []);
  // Only the call's own color: counts, not one inside a nested call.
  assert.deepStrictEqual(glowLines("BoxShadow(blurRadius: 8, offset: shift(color: Colors.purple), color: Colors.black26)\n"), []);
  assert.deepStrictEqual(glowLines("BoxShadow(blurRadius: 8, offset: const Offset(0, 4)), Container(color: Colors.purple)\n"), []);
  // A color: inside a string is not an argument.
  assert.deepStrictEqual(glowLines("BoxShadow(blurRadius: 8, label: 'color: Colors.purple')\n"), []);
});

test("sparkle-icon catches Primer SparkleFillIcon and SparklesFillIcon (issue #302)", () => {
  const sparkleLines = (src, file = "Button.tsx") =>
    scanSource(src, file).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);

  const repro = [
    'import { SparkleFillIcon, SparklesFillIcon, SparkleIcon, StarFillIcon } from "@primer/octicons-react";',
    "export const a = <SparkleFillIcon />;",
    "export const b = <SparklesFillIcon />;",
    "export const c = <SparkleIcon />;",
    "export const d = <StarFillIcon />;",
    "export const e = <SparkleFillIconButton />;",
  ].join("\n");
  assert.deepStrictEqual(sparkleLines(repro), [1, 2, 3, 4]);

  const ask = [
    'import { SparkleFillIcon, SparklesFillIcon } from "@primer/octicons-react";',
    "",
    "export const Ask = () => <button><SparkleFillIcon /> Ask</button>;",
    "export const Summarize = () => <button><SparklesFillIcon /> Summarize</button>;",
  ].join("\n");
  assert.deepStrictEqual(sparkleLines(ask, "Ask.tsx"), [1, 3, 4]);
});

test("drawer-nav catches Angular Material mat-sidenav and mat-drawer (issue #300)", () => {
  const drawerLines = (src, file = "shell.component.html") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  const repro = [
    "<mat-sidenav-container>",
    '  <mat-sidenav mode="side" opened>',
    "    <mat-nav-list>Menu</mat-nav-list>",
    "  </mat-sidenav>",
    "  <mat-sidenav-content>Main</mat-sidenav-content>",
    "</mat-sidenav-container>",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(repro), [2]);

  const drawer = [
    "<mat-drawer-container>",
    '  <mat-drawer mode="side">Menu</mat-drawer>',
    "  <mat-drawer-content>Main</mat-drawer-content>",
    "</mat-drawer-container>",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(drawer), [2]);

  assert.deepStrictEqual(drawerLines("<mat-tab-group><mat-tab label='Home'></mat-tab></mat-tab-group>\n"), []);

  assert.deepStrictEqual(drawerLines("<mat-sidenav-container>\n  <mat-sidenav-content>Main</mat-sidenav-content>\n</mat-sidenav-container>\n"), []);
  assert.deepStrictEqual(drawerLines("<mat-drawer-container>\n  <mat-drawer-content>Main</mat-drawer-content>\n</mat-drawer-container>\n"), []);
});

test("drawer-nav catches Vuetify v-navigation-drawer and VNavigationDrawer (issue #301)", () => {
  const drawerLines = (src, file = "App.vue") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  const kebab = [
    "<template>",
    "  <v-app>",
    '    <v-navigation-drawer v-model="drawer">',
    "      <v-list>Menu</v-list>",
    "    </v-navigation-drawer>",
    "  </v-app>",
    "</template>",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(kebab), [3]);

  const pascal = "<template><VNavigationDrawer /></template>\n";
  assert.deepStrictEqual(drawerLines(pascal), [1]);

  const quiet = "<template><v-bottom-navigation><v-tabs /></v-bottom-navigation></template>\n";
  assert.deepStrictEqual(drawerLines(quiet), []);
});

test("drawer-nav catches Flutter's endDrawer, not a bottom navigation bar (issue #327)", () => {
  const lines = (src, file = "home.dart") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => [f.line, f.severity]);
  // Issue #327 repro:
  const repro = [
    "import 'package:flutter/material.dart';",
    "",
    "class Home extends StatelessWidget {",
    "  @override",
    "  Widget build(BuildContext context) {",
    "    return Scaffold(",
    "      endDrawer: const Drawer(child: Text('Menu')),",
    "      body: const Text('Home'),",
    "    );",
    "  }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(repro), [[7, "noticeable"]]);

  // Both sides, with and without const, and the Material 3 NavigationDrawer
  for (const line of [
    "drawer: Drawer(child: menu),",
    "drawer: const Drawer(child: menu),",
    "endDrawer: Drawer(child: menu),",
    "endDrawer: const Drawer(child: menu),",
    "endDrawer: NavigationDrawer(children: items),",
  ]) {
    assert.deepStrictEqual(lines(`Scaffold(\n  ${line}\n)\n`), [[2, "noticeable"]], line);
  }

  // Quiet case: a Scaffold with only a bottom navigation bar
  assert.deepStrictEqual(lines("Scaffold(\n  bottomNavigationBar: NavigationBar(destinations: tabs),\n  body: const Text('Home'),\n)\n"), []);
});

test("drawer-nav catches Compose DismissibleNavigationDrawer and ModalNavigationDrawer, not PermanentNavigationDrawer (issue #328)", () => {
  const drawerLines = (src, file = "Home.kt") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  const dismissible = [
    "@Composable",
    "fun Home() {",
    '    DismissibleNavigationDrawer(drawerContent = { Text("Menu") }) {',
    '        Text("Home")',
    "    }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(dismissible), [3]);

  const modal = dismissible.replace("DismissibleNavigationDrawer", "ModalNavigationDrawer");
  assert.deepStrictEqual(drawerLines(modal), [3]);

  const permanent = dismissible.replace("DismissibleNavigationDrawer", "PermanentNavigationDrawer");
  assert.deepStrictEqual(drawerLines(permanent), []);

  const importOnly = [
    "import androidx.compose.material3.DismissibleNavigationDrawer",
    "import androidx.compose.material3.PermanentNavigationDrawer",
    "@Composable",
    "fun Home() {",
    '    PermanentNavigationDrawer(drawerContent = { Text("Menu") }) {',
    '        Text("Home")',
    "    }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(importOnly), []);
  assert.deepStrictEqual(
    scanSource(dismissible, "Home.kt", { kind: "web" }).filter((f) => f.rule === "drawer-nav"),
    [],
  );

  const unusedImport = [
    "import androidx.compose.material3.DismissibleNavigationDrawer",
    "@Composable",
    "fun Home() { Text(\"Home\") }",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(unusedImport), []);
});

test("drawer-nav catches Compose Material 2 ModalDrawer (issue #339)", () => {
  const drawerLines = (src, file = "Home.kt") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  const modalDrawer = [
    "@Composable",
    "fun Home() {",
    '    ModalDrawer(drawerContent = { Text("Menu") }) {',
    '        Text("Home")',
    "    }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(modalDrawer), [3]);

  assert.deepStrictEqual(drawerLines(modalDrawer.replace("ModalDrawer", "ModalNavigationDrawer")), [3]);
  assert.deepStrictEqual(drawerLines(modalDrawer.replace("ModalDrawer", "DismissibleNavigationDrawer")), [3]);
  assert.deepStrictEqual(drawerLines(modalDrawer.replace("ModalDrawer", "PermanentNavigationDrawer")), []);

  const importOnly = [
    "import androidx.compose.material.ModalDrawer",
    "@Composable",
    'fun Home() { Text("Home") }',
  ].join("\n");
  assert.deepStrictEqual(drawerLines(importOnly), []);
});

test("drawer-nav catches Compose Material 2 Scaffold drawerContent, not topBar (issue #462)", () => {
  const drawerLines = (src, file = "Drawer.kt") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  const scaffold = [
    "@Composable",
    "fun Home() {",
    '    Scaffold(drawerContent = { Text("Inbox") }) { padding -> Content(padding) }',
    "}",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(scaffold), [3]);

  const multiline = [
    "@Composable",
    "fun Home() {",
    "    Scaffold(",
    '        topBar = { TopAppBar(title = { Text("Home") }) },',
    '        drawerContent = { Text("Inbox") },',
    "    ) { padding -> Content(padding) }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(multiline), [5]);

  assert.deepStrictEqual(drawerLines(scaffold.replace("drawerContent", "topBar")), []);
});

test("drawer-nav catches Flutter CupertinoIcons.bars and line_horizontal_3 (issue #338)", () => {
  const drawerLines = (src, file = "home.dart") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  for (const icon of [
    "CupertinoIcons.bars",
    "CupertinoIcons.line_horizontal_3",
    "Icons.menu",
  ]) {
    assert.deepStrictEqual(drawerLines(`Icon(${icon})\n`), [1], icon);
  }

  for (const quiet of [
    "CupertinoIcons.line_horizontal_3_decrease",
    "CupertinoIcons.line_horizontal_3_decrease_circle",
  ]) {
    assert.deepStrictEqual(drawerLines(`Icon(${quiet})\n`), [], quiet);
  }
});

test("drawer-nav catches Flutter Symbols.menu and Icons.menu_open (issue #757)", () => {
  const drawerLines = (src, kind = "mobile") =>
    scanSource(src, "lib/home_page.dart", { kind }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  for (const icon of [
    "Symbols.menu",
    "Symbols.menu_rounded",
    "Symbols.menu_outlined",
    "Symbols.menu_sharp",
    "Symbols.menu_open",
    "Icons.menu_open",
    "Icons.menu_open_rounded",
    "Icons.menu_open_outlined",
    "Icons.menu_open_sharp",
  ]) {
    assert.deepStrictEqual(drawerLines(`IconButton(icon: const Icon(${icon}), onPressed: openDrawer)\n`, "mobile"), [1], icon);
    assert.deepStrictEqual(drawerLines(`IconButton(icon: const Icon(${icon}), onPressed: openDrawer)\n`, "universal"), [1], `${icon} universal`);
  }

  for (const quiet of [
    "Icons.menu_book",
    "Symbols.menu_book",
    "Icons.restaurant_menu",
  ]) {
    assert.deepStrictEqual(drawerLines(`IconButton(icon: const Icon(${quiet}), onPressed: open)\n`), [], quiet);
  }
});

test("drawer-nav catches Compose MenuOpen and TwoTone menu icons (issue #841)", () => {
  const drawerLines = (src, kind = "mobile") =>
    scanSource(src, "HomeTopBar.kt", { kind }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  for (const icon of [
    "Icons.AutoMirrored.Filled.MenuOpen",
    "Icons.Filled.MenuOpen",
    "Icons.AutoMirrored.Outlined.MenuOpen",
    "Icons.AutoMirrored.Rounded.MenuOpen",
    "Icons.AutoMirrored.Sharp.MenuOpen",
    "Icons.TwoTone.Menu",
    "Icons.AutoMirrored.Filled.Menu",
  ]) {
    assert.deepStrictEqual(drawerLines(`Icon(${icon}, contentDescription = "Menu")\n`), [1], icon);
    assert.deepStrictEqual(drawerLines(`Icon(${icon}, contentDescription = "Menu")\n`, "universal"), [1], `${icon} universal`);
  }

  for (const quiet of [
    "Icons.Outlined.MenuBook",
    "Icons.Filled.RestaurantMenu",
  ]) {
    assert.deepStrictEqual(drawerLines(`Icon(${quiet}, contentDescription = "Recipes")\n`), [], quiet);
  }
});

test("img-no-alt catches Vant van-image and VanImage without alt (issue #340)", () => {
  const imgLines = (src, file = "Avatar.vue") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);

  assert.deepStrictEqual(imgLines('<template>\n  <van-image src="/avatar.png" width="80" height="80" />\n</template>\n'), [2]);
  assert.deepStrictEqual(imgLines('<template>\n  <VanImage src="/avatar.png" />\n</template>\n'), [2]);

  for (const tag of [
    '<van-image src="/avatar.png" alt="Avatar" />',
    '<van-image src="/avatar.png" alt="" />',
    '<van-image src="/avatar.png" :alt="name" />',
    '<VanImage src="/avatar.png" alt="Avatar" />',
    '<van-image-preview show />',
  ]) {
    assert.deepStrictEqual(imgLines(`<template>\n  ${tag}\n</template>\n`), [], tag);
  }
});

test("drawer-nav catches @expo/vector-icons bars icon name (issue #337)", () => {
  const drawerLines = (src, file = "Header.tsx") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  for (const attr of [
    'name="bars"',
    "name='bars'",
    'icon="bars"',
    "icon='bars'",
    'name="menu"',
  ]) {
    assert.deepStrictEqual(drawerLines(`<FontAwesome ${attr} size={24} />\n`), [1], attr);
  }

  // Prefix-only names stay quiet
  assert.deepStrictEqual(drawerLines('<FontAwesome name="bars-progress" size={24} />\n'), []);
});

test("drawer-nav catches Font Awesome's faBars object and fa-bars class (issue #557)", () => {
  const drawerLines = (src, kind = "mobile") =>
    scanSource(src, "Header.tsx", { kind }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  // The icon object, reported once per file at its first use.
  assert.deepStrictEqual(
    drawerLines('import { faBars } from "@fortawesome/free-solid-svg-icons";\n<FontAwesomeIcon icon={faBars} />\n'),
    [1],
  );
  assert.deepStrictEqual(drawerLines("<FontAwesomeIcon icon={faBars} />\n"), [1]);

  // The class, beside any style class.
  for (const cls of ["fa-solid fa-bars", "fas fa-bars", "fa-bars fa-lg", "fa-regular fa-bars"]) {
    assert.deepStrictEqual(drawerLines(`<i className="${cls}" />\n`), [1], cls);
  }

  // Longer names are other icons.
  for (const src of [
    "<FontAwesomeIcon icon={faBarsProgress} />\n",
    "<FontAwesomeIcon icon={faBarsStaggered} />\n",
    '<i className="fa-solid fa-bars-progress" />\n',
    '<i className="fa-solid fa-bars-staggered" />\n',
  ]) {
    assert.deepStrictEqual(drawerLines(src), [], src);
  }

  // The rule stays mobile and universal only.
  assert.deepStrictEqual(drawerLines("<FontAwesomeIcon icon={faBars} />\n", "web"), []);
  assert.deepStrictEqual(drawerLines('<i className="fa-solid fa-bars" />\n', "web"), []);
});

test("sparkle-icon catches Material Design Icons' creation icon (issue #357)", () => {
  const sparkleLines = (src, file, kind) =>
    scanSource(src, file, { kind }).filter((f) => f.rule === "sparkle-icon").map((f) => f.line);

  // @mdi/font class names, as in Vuetify's prepend-icon.
  for (const name of ["mdi-creation", "mdi-creation-outline"]) {
    assert.deepStrictEqual(sparkleLines(`<template>\n  <v-btn prepend-icon="${name}">Ask</v-btn>\n</template>\n`, "AskButton.vue", "web"), [2], name);
    assert.deepStrictEqual(sparkleLines(`<i class="mdi ${name}"></i>\n`, "ask.html", "web"), [1], name);
  }
  // @mdi/js path exports.
  for (const name of ["mdiCreation", "mdiCreationOutline"]) {
    assert.deepStrictEqual(sparkleLines(`import { ${name} } from "@mdi/js";\n`, "icons.ts", "web"), [1], name);
  }
  // MaterialCommunityIcons in @expo/vector-icons, and icon= attributes.
  for (const attr of ['name="creation"', "name='creation'", 'icon="creation"', 'name="creation-outline"', 'icon="creation-outline"']) {
    assert.deepStrictEqual(sparkleLines(`<MaterialCommunityIcons ${attr} size={20} />\n`, "AskButton.tsx", "mobile"), [1], attr);
  }
  // Spaces around =, a static JSX string, other icon components, and handlers before the name.
  for (const src of [
    '<MaterialCommunityIcons name = "creation" />\n',
    '<MaterialCommunityIcons name={"creation"} />\n',
    "<MaterialCommunityIcons icon={ 'creation-outline' } />\n",
    '<ion-icon name="creation"></ion-icon>\n',
    '<Icon name="creation" />\n',
    '<MaterialCommunityIcons onPress={() => ask()} name="creation" />\n',
    '<MaterialCommunityIcons onPress={() => count < 2 && ask()} name="creation" />\n',
    '<MaterialCommunityIcons onPress={() => count > 2 && ask()} name="creation" />\n',
  ]) {
    assert.deepStrictEqual(sparkleLines(src, "AskButton.tsx", "mobile"), [1], src);
  }

  // creation as an ordinary word stays quiet.
  for (const src of [
    'const sort = { sortBy: "creation" };\n',
    '<Select name="creationDate" />\n',
    '<input name="creation-date" />\n',
    // a form field named creation is not an icon
    '<input name="creation" />\n',
    '<TextField name={"creation"} label="Created" />\n',
    // a braced value that goes on past the string is some other name
    '<MaterialCommunityIcons name={"creation" + "Date"} />\n',
    "<MaterialCommunityIcons icon={'creation' + suffix} />\n",
    "const mdiCreationDate = 1;\n",
    '<i class="mdi mdi-creation-date"></i>\n',
  ]) {
    assert.deepStrictEqual(sparkleLines(src, "a.tsx", "web"), [], src);
  }
});

test("focus-removed judges a CSS outline: none by its own rule, not the whole file (issue #496)", () => {
  const lines = (src, file = "a.css") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Issue #496 repro: a ring in the same rule replaces the outline, and a
  // :focus-visible rule for another element does not cover .card.
  assert.deepStrictEqual(lines(".btn:focus { outline: none; box-shadow: 0 0 0 3px #2563eb; }\n"), []);
  assert.deepStrictEqual(lines(".link:focus-visible { outline: 2px solid #2563eb; }\n.card:focus { outline: none; }\n"), [2]);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; }\n.btn:focus-visible { outline: 2px solid #2563eb; }\n"), []);
  assert.deepStrictEqual(lines(".card:focus { outline: none; }\n"), [1]);
  // The other replacements and selectors a rule is read for.
  assert.deepStrictEqual(lines(".btn:focus:not(:focus-visible) { outline: none; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus {\n  outline: none;\n  outline: 2px solid #2563eb;\n}\n"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; border-color: #2563eb; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; box-shadow: none; }\n"), [1]);
  assert.deepStrictEqual(lines(":focus-visible { outline: 2px solid #2563eb; }\n.card:focus { outline: none; }\n"), []);
  assert.deepStrictEqual(lines(".a:focus, .b:focus { outline: none; }\n.a:focus-visible { outline: 2px solid; }\n"), [1]);
  // A shadow or border in a rule for the resting state is the element's look, not a focus ring.
  assert.deepStrictEqual(lines(".input { outline: none; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05); }\n"), [1]);
  assert.deepStrictEqual(lines(".a { outline: none; outline: 2px solid transparent; }\n"), [1]);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; box-shadow: 0 0 0 3px transparent; }\n"), [1]);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; outline: 2px; }\n"), [1]);
  // Selectors match by the element they style.
  assert.deepStrictEqual(lines(":is(.a, .b):focus { outline: none; }\n:is(.a, .b):focus-visible { outline: 2px solid; }\n"), []);
  assert.deepStrictEqual(lines(".nav > a:focus { outline: none; }\n.nav>a:focus-visible { outline: 2px solid; }\n"), []);
  assert.deepStrictEqual(lines(".a:focus { outline: none; }\n.a:focus-visible::after { outline: 2px solid; }\n"), []);
  assert.deepStrictEqual(lines(":where(:focus-visible) { outline: 2px solid; }\n.card:focus { outline: none; }\n"), []);
  assert.deepStrictEqual(lines(".form:has(:focus-visible) { outline: 2px solid; }\n.card:focus { outline: none; }\n"), [2]);
  assert.deepStrictEqual(lines(".nav :focus-visible { outline: 2px solid; }\n.card:focus { outline: none; }\n"), [2]);
  assert.deepStrictEqual(lines(".nav :focus { outline: none; }\n.nav :focus-visible { outline: 2px solid; }\n"), []);
  assert.deepStrictEqual(lines("body:focus-visible { outline: 2px solid; }\n.card:focus { outline: none; }\n"), [2]);
  assert.deepStrictEqual(lines(".a:focus-visible, .card:focus { outline: none; }\n"), [1]);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; }\n@media print {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), [1]);
  assert.deepStrictEqual(lines("@media print {\n  .btn:focus { outline: none; }\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; }\n@media screen {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; }\n@supports selector(:focus-visible) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  // Container names and style queries keep their case, the rest does not.
  assert.deepStrictEqual(lines("@container Card (min-width: 1px) {\n  .btn:focus { outline: none; }\n}\n@container card (min-width: 1px) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), [2]);
  assert.deepStrictEqual(lines("@CONTAINER Card (min-width: 1px) {\n  .btn:focus { outline: none; }\n}\n@container Card (min-width: 1px) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines("@container Card (MIN-WIDTH: 1px) {\n  .btn:focus { outline: none; }\n}\n@container Card (min-width: 1px) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines("@container (MIN-WIDTH: 1px) {\n  .btn:focus { outline: none; }\n}\n@container (min-width: 1px) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines("@container NOT (min-width: 1px) {\n  .btn:focus { outline: none; }\n}\n@container not (min-width: 1px) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines("@container Card (min-width: 1px) AND (max-width: 9px) {\n  .btn:focus { outline: none; }\n}\n@container Card (min-width: 1px) and (max-width: 9px) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines("@container STYLE(--Theme: dark) {\n  .btn:focus { outline: none; }\n}\n@container style(--Theme: dark) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines("@container style(--Theme: dark) {\n  .btn:focus { outline: none; }\n}\n@container style(--theme: dark) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), [2]);
  assert.deepStrictEqual(lines("@MEDIA (MIN-WIDTH: 1px) {\n  .btn:focus { outline: none; }\n}\n@media (min-width: 1px) {\n  .btn:focus-visible { outline: 2px solid; }\n}\n"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; @apply px-4; }\n"), [1]);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; @apply ring-0; }\n"), [1]);
  assert.deepStrictEqual(lines(".a:focus:not(:focus-visible), .b:focus:not(:focus-visible) { outline: none; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; }\n.btn:hover:focus-visible { outline: 2px solid; }\n"), [1]);
  // A ring from a mixin cannot be read, so it counts as the replacement in a focus rule.
  assert.deepStrictEqual(lines(".x:focus-visible { outline: 2px solid; }\n.btn:focus { outline: none; @apply ring-2 ring-blue-500; }\n"), []);
  // A <style> block in a web file is read the same way.
  assert.deepStrictEqual(
    lines("<style>\n.link:focus-visible { outline: 2px solid; }\n.card:focus { outline: none; }\n</style>\n", "Card.vue"),
    [3],
  );
  // Nested rules hide the element a selector styles, so SCSS keeps the file-wide check.
  assert.deepStrictEqual(lines(".a { &:focus { outline: none; } }\n.a:focus-visible { outline: 2px solid; }\n", "a.scss"), []);
  assert.deepStrictEqual(lines(".a:focus { outline: none; }\n.a { &:focus-visible { outline: 2px solid; } }\n", "a.scss"), []);
  assert.deepStrictEqual(lines(".a { &:focus { outline: none; } }\n", "a.scss"), [1]);
  assert.deepStrictEqual(lines("@mixin spacing { padding: 1rem; }\n.btn:focus { outline: none; @include spacing; }\n", "a.scss"), [2]);
  assert.deepStrictEqual(lines("@mixin halo($c) { box-shadow: 0 0 0 3px $c; }\n.btn:focus { outline: none; @include halo(blue); }\n", "a.scss"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; @include mixins.focus-ring; }\n", "a.scss"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: none; @include spacing(2); }\n", "a.scss"), [1]);
});

test("focus-removed accepts a border shorthand or a single border side as the focus style", () => {
  const flags = (css) => scanSource(css, "focus.css", { kind: "web" }).filter((f) => f.rule === "focus-removed").length;
  for(const border of [
    "border: 1px solid #2563eb",
    "border: solid 0.5px rgb(0 0 0 / 50%)",
    "border-bottom: 1px solid var(--c-text-base)",
    "border-inline-start: 2px dashed red",
    "border-bottom-color: #2563eb",
  ]) {
    assert.strictEqual(flags(`.field:focus { outline: none; ${border}; }\n`), 0, border);
  }

  for(const border of [
    "border: none",
    "border: 0",
    "border: 0 solid red",
    "border: solid 0px red",
    "border: 1px solid transparent",
    "border-bottom: 1px var(--solid)",
    "border-bottom-color: transparent",
    "border-bottom-left-radius: 4px",
    "--border: 1px solid red",
    "$border: 1px solid red",
    "@border: 1px solid red",
  ]) {
    assert.strictEqual(flags(`.field:focus { outline: none; ${border}; }\n`), 1, border);
  }

  // a border on the resting state is not a focus style
  assert.strictEqual(flags(".field { outline: none; border: 1px solid #ccc; }\n"), 1);
});

test("focus-removed leaves a decimal outline width like outline: 0.125rem alone (issue #359)", () => {
  const focusLines = (src) =>
    scanSource(src, "focus.css", { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);

  for (const decl of ["outline: 0.125rem solid #1d4ed8;", "outline: 0.5px dotted red;", "outline: 0.2em auto;", "outline: .5px solid;", "outline: 0.05px solid;", "outline: 0.50px solid;"]) {
    assert.deepStrictEqual(focusLines(`.button:focus {\n  ${decl}\n}\n`), [], decl);
  }
  for (const decl of ["outline: 0", "outline: 0;", "outline: 0px;", "outline: none;", "outline: 0 none;", "outline: 0.0px solid;", "outline: 0.00;", "outline: .0;", "outline: 0.0rem solid;", "outline: 0em;", "outline: .0EM solid;", "outline: 0rem;"]) {
    assert.deepStrictEqual(focusLines(`.button:focus {\n  ${decl}\n}\n`), [2], decl);
  }
});

test("slop-gradient's fix points to the Brand section of .unslop-anything/chart.md (issue #362)", () => {
  const { fix } = rules.find((r) => r.id === "slop-gradient");
  assert.match(fix, /\.unslop-anything\/chart\.md/);
  assert.match(fix, /Brand/);
  assert.doesNotMatch(fix, /decisions\.md/);
});

test("clickable-div catches click handlers on i and svg icon elements (issue #358)", () => {
  const clickLines = (src, file = "Toast.tsx") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "clickable-div").map((f) => f.line);

  const toast = [
    "export function Toast({ onClose }) {",
    "  return (",
    '    <div className="toast">',
    "      <p>Saved</p>",
    '      <i className="fa fa-xmark" onClick={onClose} />',
    '      <svg viewBox="0 0 16 16" onClick={onClose}><path d="M4 4l8 8M12 4l-8 8" /></svg>',
    '      <span className="close" onClick={onClose}>x</span>',
    "    </div>",
    "  );",
    "}",
    "",
  ].join("\n");
  assert.deepStrictEqual(clickLines(toast), [5, 6, 7]);

  for (const [src, file] of [
    ['<i class="mdi mdi-close" @click="close"></i>\n', "Close.vue"],
    ['<svg viewBox="0 0 16 16" (click)="close()"></svg>\n', "close.component.html"],
    ['<i class="bi bi-x" onclick="closeToast()"></i>\n', "toast.html"],
  ]) {
    assert.deepStrictEqual(clickLines(src, file), [1], src);
  }

  for (const src of [
    '<svg role="button" tabIndex={0} onClick={onClose} viewBox="0 0 16 16" />\n',
    '<input type="checkbox" onClick={toggle} />\n',
    '<iframe src="/x" onClick={noop} />\n',
    "<svgIcon onClick={onClose} />\n",
    '<i className="fa fa-check" />\n',
  ]) {
    assert.deepStrictEqual(clickLines(src), [], src);
  }
});

test("icon-tile reads a web tile written with arbitrary Tailwind values", () => {
  const tileLines = (classes) =>
    scanSource(
      `export const Row = () => (\n  <div className="${classes}">\n    <Bolt className="size-5" />\n  </div>\n);\n`,
      "FeatureRow.tsx",
      { kind: "web" },
    )
      .filter((f) => f.rule === "icon-tile")
      .map((f) => f.line);
  assert.deepStrictEqual(tileLines("flex size-[40px] items-center justify-center rounded-xl bg-[#6366f1]/10"), [2]);
  assert.deepStrictEqual(tileLines("flex h-[40px] w-[40px] items-center justify-center rounded-xl bg-[#6366f1]/10"), [2]);
  assert.deepStrictEqual(tileLines("grid size-[56px] place-items-center rounded-2xl bg-[rgb(99_102_241)]/10"), [2]);
  assert.deepStrictEqual(tileLines("flex size-10 items-center justify-center rounded-[10px] bg-indigo-500/10"), [2]);
  assert.deepStrictEqual(tileLines("flex size-10 items-center justify-center rounded-[0.75rem] bg-indigo-500/10"), [2]);
  assert.deepStrictEqual(tileLines("flex size-10 items-center justify-center rounded-[0px] bg-indigo-500/10"), []);
  // Quiet: the same square with a solid fill, with a size outside the band the
  // scale's 8-14 classes draw, and with a minimum width rather than a size.
  assert.deepStrictEqual(tileLines("flex size-[40px] items-center justify-center rounded-xl bg-[#6366f1]"), []);
  assert.deepStrictEqual(tileLines("flex size-[64px] items-center justify-center rounded-xl bg-[#6366f1]/10"), []);
  assert.deepStrictEqual(tileLines("flex min-w-[40px] items-center justify-center rounded-xl bg-[#6366f1]/10"), []);

  // The tile split across the strings of one cn() / clsx() / twMerge() call reports once,
  // on the call's line (issue #1571).
  const callLines = (call) =>
    scanSource(
      `import { cn } from "@/lib/utils";\nexport const Feature = ({ className }) => (\n  <div className={${call}}>\n    <Zap />\n  </div>\n);\n`,
      "Feature.tsx",
      { kind: "web" },
    )
      .filter((f) => f.rule === "icon-tile")
      .map((f) => f.line);
  assert.deepStrictEqual(callLines('cn("flex h-12 w-12 items-center justify-center", "rounded-lg bg-indigo-100", className)'), [3]);
  assert.deepStrictEqual(callLines('clsx("flex size-[40px] items-center justify-center", "rounded-xl bg-[#6366f1]/10")'), [3]);
  assert.deepStrictEqual(callLines('twMerge("rounded-lg bg-indigo-100", "flex h-12 w-12 items-center justify-center rounded-lg")'), [3]);
  // Quiet: strings that never add up to a tile, with no tint or no centering.
  assert.deepStrictEqual(callLines('cn("flex h-12 w-12 items-center justify-center", "rounded-lg bg-indigo-600", className)'), []);
  assert.deepStrictEqual(callLines('cn("flex h-12 w-12", "rounded-lg bg-indigo-100", className)'), []);

  // A tile in a single-quoted string inside a double-quoted Vue :class or Angular [ngClass]
  // value reports like the plain class does (issue #1645).
  const boundLines = (file, src) =>
    scanSource(src, file, { kind: "web" })
      .filter((f) => f.rule === "icon-tile")
      .map((f) => f.line);
  assert.deepStrictEqual(boundLines("Feature.vue", `<template>\n  <div :class="['flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-100', size]">\n    <ZapIcon />\n  </div>\n</template>\n`), [2]);
  assert.deepStrictEqual(boundLines("feature.component.html", `<div [ngClass]="{ 'flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-100': showTile }">\n  <lucide-icon name="zap"></lucide-icon>\n</div>\n`), [1]);
  // Quiet: a :class value with no tint, or with no centering, never adds up to a tile.
  assert.deepStrictEqual(boundLines("Feature.vue", `<template>\n  <div :class="['flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-600', size]">\n    <ZapIcon />\n  </div>\n</template>\n`), []);
  assert.deepStrictEqual(boundLines("Feature.vue", `<template>\n  <div :class="['flex h-12 w-12 rounded-lg bg-indigo-100', size]">\n    <ZapIcon />\n  </div>\n</template>\n`), []);
});

test("icon-tile leaves a tinted button with side padding and no fixed width alone", () => {
  const flags = (classes) => scanSource(`<button className="${classes}">Save</button>\n`, "a.tsx", { kind: "web" }).filter((f) => f.rule === "icon-tile").length;
  const look = "flex items-center justify-center rounded-md bg-primary/10";
  for(const size of ["h-10 px-4", "h-[44px] px-[16px]", "h-10 w-full px-4", "h-9 min-w-24 px-3"]) {
    assert.strictEqual(flags(`${size} ${look}`), 0, size);
  }

  for(const size of ["h-10 w-10", "size-10", "h-10 w-10 px-2", "size-10 px-2", "h-[40px] w-[40px] px-2", "h-10", "h-10 px-0"]) {
    assert.strictEqual(flags(`${size} ${look}`), 1, size);
  }
});

test("icon-tile reads Mantine's ThemeIcon", () => {
  const tiles = (src) => scanSource(src, "Features.tsx", { kind: "web" }).filter((f) => f.rule === "icon-tile").length;
  for(const src of [
    '<ThemeIcon size="xl" radius="md" variant="light"><IconBolt /></ThemeIcon>\n',
    '<ThemeIcon size={44} variant="gradient" gradient={{ from: "blue", to: "cyan" }}><IconBolt /></ThemeIcon>\n',
    '<ThemeIcon variant="light"><IconBolt /></ThemeIcon>\n',
    '<ThemeIcon size="lg" color="teal"><IconCheck /></ThemeIcon>\n',
  ]) {
    assert.strictEqual(tiles(src), 1, src);
  }

  // A small list bullet and the variants with no fill stay quiet
  for(const src of [
    '<ThemeIcon size={24} radius="xl"><IconCheck /></ThemeIcon>\n',
    '<ThemeIcon size="sm"><IconCheck /></ThemeIcon>\n',
    '<ThemeIcon variant="outline" size="xl"><IconBolt /></ThemeIcon>\n',
    '<ThemeIcon variant="transparent"><IconBolt /></ThemeIcon>\n',
    "<ThemeIconGroup />\n",
  ]) {
    assert.strictEqual(tiles(src), 0, src);
  }
});

test("icon-tile flags a Flutter Container icon tile", () => {
  const tileLines = (src) =>
    scanSource(src, "row.dart", { kind: "mobile" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);
  assert.deepStrictEqual(
    tileLines(
      `Widget tile() => Container(width: 40, height: 40, decoration: BoxDecoration(color: Colors.blue.withOpacity(0.1), borderRadius: BorderRadius.circular(10)), child: const Icon(Icons.bolt, color: Colors.blue));`,
    ),
    [1],
  );
});

test("icon-tile flags a Flutter Container icon tile with withValues", () => {
  const tileLines = (src) =>
    scanSource(src, "row.dart", { kind: "mobile" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);
  assert.deepStrictEqual(
    tileLines(
      `Widget tile() => Container(width: 40, height: 40, decoration: BoxDecoration(color: Colors.blue.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(10)), child: const Icon(Icons.bolt, color: Colors.blue));`,
    ),
    [1],
  );
});

test("icon-tile flags Flutter pale swatches and container roles (issue #847)", () => {
  const tileLines = (color, width = 40, height = 40, radius = 12) =>
    scanSource(
      `Container(\n  width: ${width},\n  height: ${height},\n  decoration: BoxDecoration(\n    color: ${color},\n    borderRadius: BorderRadius.circular(${radius}),\n  ),\n  child: Icon(Icons.bolt),\n)\n`,
      "lib/feature_row.dart",
      { kind: "mobile" },
    )
      .filter((f) => f.rule === "icon-tile")
      .map((f) => f.line);
  for (const color of ["Colors.indigo.shade50", "Colors.indigo[100]", "Theme.of(context).colorScheme.primaryContainer", "Theme.of(context).colorScheme.tertiaryContainer"]) {
    assert.deepStrictEqual(tileLines(color), [1], color);
  }
  for (const color of ["Colors.grey.shade100", "Colors.blueGrey[50]", "Colors.indigo", "Colors.indigo.shade500"]) {
    assert.deepStrictEqual(tileLines(color), [], color);
  }
  assert.deepStrictEqual(tileLines("Colors.indigo[ 50 ]"), [1]);
  assert.deepStrictEqual(tileLines("ColorScheme.of(context).secondaryContainer"), [1]);
  assert.deepStrictEqual(tileLines("Theme.of(context).colorScheme . primaryContainer"), [1]);
  assert.deepStrictEqual(tileLines("Colors.indigo.shade50.withOpacity(0.0)"), []);
  assert.deepStrictEqual(tileLines("Colors.indigo.shade50.withOpacity(0.1)"), [1]);
});

test("icon-tile stays quiet for a Flutter circle icon tile", () => {
  const tileLines = (src) =>
    scanSource(src, "row.dart", { kind: "mobile" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);
  assert.deepStrictEqual(
    tileLines(
      `Widget tile() => Container(width: 40, height: 40, decoration: BoxDecoration(color: Colors.blue.withOpacity(0.1), shape: BoxShape.circle), child: const Icon(Icons.bolt, color: Colors.blue));`,
    ),
    [],
  );
});

test("nested-cards catches Flutter's Card.filled and Card.outlined (issue #356)", () => {
  const cardLines = (src) =>
    scanSource(src, "plans.dart", { kind: "mobile" }).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  const tree = (outer, inner) =>
    `import 'package:flutter/material.dart';\nclass Plans extends StatelessWidget {\n  @override\n  Widget build(BuildContext context) {\n    return ${outer}(\n      child: Column(children: [${inner}(child: Text('Pro'))]),\n    );\n  }\n}\n`;

  assert.deepStrictEqual(cardLines(tree("Card.outlined", "Card.filled")), [5]);
  assert.deepStrictEqual(cardLines(tree("Card.filled", "Card")), [5]);
  assert.deepStrictEqual(cardLines(tree("Card", "Card.filled")), [5]);
  assert.deepStrictEqual(cardLines(tree("Card.outlined", "Card.outlined")), [5]);
  // A single named-constructor card with no card inside stays quiet.
  assert.deepStrictEqual(cardLines(tree("Card.outlined", "Padding")), []);
  assert.deepStrictEqual(cardLines(tree("Card.filled", "ListTile")), []);
});

test("nested-cards reads Android XML MaterialCardView and CardView nesting (issue #561)", () => {
  const cardLines = (src) =>
    scanSource(src, "item_order.xml", { kind: "mobile" }).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  const card = "com.google.android.material.card.MaterialCardView";
  const layout = (outer, inner) =>
    `<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">\n  <${outer} android:layout_width="match_parent">\n    ${inner}\n  </${outer}>\n</LinearLayout>\n`;

  assert.deepStrictEqual(cardLines(layout(card, `<${card} android:layout_width="match_parent"><TextView android:text="Inner" /></${card}>`)), [2]);
  assert.deepStrictEqual(cardLines(layout("androidx.cardview.widget.CardView", `<CardView><TextView android:text="Inner" /></CardView>`)), [2]);
  // Quiet: a self-closing card, siblings, and a card holding a button or chips.
  assert.deepStrictEqual(cardLines(`<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">\n  <${card} android:layout_width="match_parent" />\n</LinearLayout>\n`), []);
  assert.deepStrictEqual(cardLines(`<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">\n  <${card}><TextView android:text="A" /></${card}>\n  <${card}><TextView android:text="B" /></${card}>\n</LinearLayout>\n`), []);
  assert.deepStrictEqual(cardLines(layout(card, `<com.google.android.material.button.MaterialButton android:text="Go" />`)), []);
  assert.deepStrictEqual(cardLines(layout(card, `<com.google.android.material.chip.ChipGroup android:id="@+id/tags" />`)), []);
  // An item layout whose root is a MaterialCardView is scanned.
  assert.deepStrictEqual(
    cardLines(`<${card} xmlns:android="http://schemas.android.com/apk/res/android">\n  <${card}><TextView android:text="Inner" /></${card}>\n</${card}>\n`),
    [1],
  );
});

test("nested-cards scans bare Android card tags and multiline XML attributes (issue #561)", () => {
  const cardLines = (src) =>
    scanSource(src, "item_order.xml", { kind: "mobile" }).filter((f) => f.rule === "nested-cards").map((f) => f.line);

  // Bare names must pass the XML stack gate without another recognized Android tag.
  assert.deepStrictEqual(cardLines("<MaterialCardView>\n  <CardView><View />\n  </CardView>\n</MaterialCardView>\n"), [1]);
  assert.deepStrictEqual(cardLines("<android.support.v7.widget.CardView>\n  <MaterialCardView><View />\n  </MaterialCardView>\n</android.support.v7.widget.CardView>\n"), [1]);

  // XML attribute values may span lines; their closing quote must not hide nested tags.
  assert.deepStrictEqual(
    cardLines('<LinearLayout>\n  <MaterialCardView android:contentDescription="first\nsecond">\n    <CardView><TextView /></CardView>\n  </MaterialCardView>\n</LinearLayout>\n'),
    [2],
  );

  // Quotes in XML text stay line-bounded, and comments remain contained separately.
  assert.deepStrictEqual(
    cardLines('<LinearLayout>\n"unclosed text\n  <MaterialCardView><CardView><TextView /></CardView></MaterialCardView>\n</LinearLayout>\n'),
    [3],
  );
  assert.deepStrictEqual(
    cardLines('<LinearLayout>\n  <!-- " comment\n    <MaterialCardView><CardView><TextView /></CardView></MaterialCardView>\n  -->\n</LinearLayout>\n'),
    [],
  );

  // A greater-than sign in one attribute must not end the tag before a later multiline value.
  assert.deepStrictEqual(
    cardLines('<LinearLayout>\n  <MaterialCardView hint="a > b" description="first\nsecond">\n    <CardView><TextView /></CardView>\n  </MaterialCardView>\n</LinearLayout>\n'),
    [2],
  );

  // XML treats a backslash as data, so it cannot escape an attribute's closing quote.
  assert.deepStrictEqual(
    cardLines('<LinearLayout>\n  <MaterialCardView description="path\\">\n    <CardView><TextView /></CardView>\n  </MaterialCardView>\n</LinearLayout>\n'),
    [2],
  );
});

test("glow-shadow skips box-shadow focus rings with no blur (issue #360)", () => {
  const glowLines = (src, file = "a.css") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);

  // Quiet: solid focus rings with zero blur (CSS, Tailwind arbitrary, JS style object)
  assert.deepStrictEqual(
    glowLines(".btn:focus {\n  box-shadow: 0 0 0 0.25rem rgba(13, 110, 253, 0.25);\n}\n"),
    [],
  );
  assert.deepStrictEqual(
    glowLines(".btn:focus {\n  box-shadow: 0 0 0 3px #3b82f6;\n}\n"),
    [],
  );
  assert.deepStrictEqual(
    glowLines('<button className="focus:shadow-[0_0_0_3px_rgba(59,130,246,0.5)]">x</button>\n', "a.tsx"),
    [],
  );
  assert.deepStrictEqual(
    glowLines('const s = { boxShadow: "0 0 0 3px rgba(13, 110, 253, 0.25)" };\n', "a.tsx"),
    [],
  );

  // Flagged: blurred colored glows, standalone or paired with a focus ring
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 24px rgba(124, 58, 237, 0.5);\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines(".btn:focus {\n  box-shadow: 0 0 0 3px rgba(13, 110, 253, 0.25), 0 0 24px rgba(124, 58, 237, 0.5);\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines('<button className="shadow-[0_0_0_3px_rgba(59,130,246,0.5),0_0_24px_rgba(124,58,237,0.5)]">x</button>\n', "a.tsx"),
    [1],
  );
  // Flagged: Tailwind arbitrary color-only shadow utilities (no length tokens)
  assert.deepStrictEqual(
    glowLines('<div className="shadow-lg shadow-[#7c3aed]">x</div>\n', "a.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    glowLines('<div className="shadow-lg shadow-[rgba(124,58,237,0.5)]">x</div>\n', "a.tsx"),
    [1],
  );
  // Flagged: other CSS length units and length functions in blur position
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 10vh #7c3aed;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 2ch #7c3aed;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 8pt #7c3aed;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 calc(12px + 4px) #7c3aed;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 var(--blur) #7c3aed;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: var(--accent) 0 0 24px;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines('<div className="shadow-lg shadow-[var(--accent)]">x</div>\n', "a.tsx"),
    [1],
  );
  // Quiet: var() offset does not shift spread into blur position
  assert.deepStrictEqual(
    glowLines(".btn:focus {\n  box-shadow: var(--x) 0 0 3px #3b82f6;\n}\n"),
    [],
  );
  assert.deepStrictEqual(
    glowLines(".btn:focus {\n  box-shadow: 0 0 0 3px var(--accent);\n}\n"),
    [],
  );
  assert.deepStrictEqual(
    glowLines(".btn:focus {\n  box-shadow: var(--x) 0 0 3px var(--accent);\n}\n"),
    [],
  );
  // Flagged: signed/exponent lengths, nested template braces, and var() offset + var() color
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 +24px #7c3aed;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: 0 0 2e1px #7c3aed;\n}\n"),
    [2],
  );
  assert.deepStrictEqual(
    glowLines('const s = { boxShadow: `0 0 ${({ blur: 24 }).blur}px #7c3aed` };\n', "a.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    glowLines(".card {\n  box-shadow: var(--x) 0 24px var(--accent);\n}\n"),
    [2],
  );
});

test("drawer-nav catches Android XML's DrawerLayout, androidx and support library (issue #355)", () => {
  const drawerLines = (src, file = "activity_main.xml") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  const androidx = [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<androidx.drawerlayout.widget.DrawerLayout",
    '    xmlns:android="http://schemas.android.com/apk/res/android"',
    '    android:id="@+id/drawer_layout"',
    '    android:layout_width="match_parent"',
    '    android:layout_height="match_parent">',
    '    <FrameLayout android:id="@+id/content" android:layout_width="match_parent" android:layout_height="match_parent" />',
    '    <com.google.android.material.navigation.NavigationView android:id="@+id/nav_view" android:layout_width="wrap_content" android:layout_height="match_parent" android:layout_gravity="start" />',
    "</androidx.drawerlayout.widget.DrawerLayout>",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(androidx), [2]);

  const support = [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<android.support.v4.widget.DrawerLayout",
    '    xmlns:android="http://schemas.android.com/apk/res/android"',
    '    android:layout_width="match_parent"',
    '    android:layout_height="match_parent">',
    '    <ListView android:id="@+id/left_drawer" android:layout_width="240dp" android:layout_height="match_parent" android:layout_gravity="start" />',
    "</android.support.v4.widget.DrawerLayout>",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(support), [2]);

  const quiet = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<androidx.coordinatorlayout.widget.CoordinatorLayout xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <FrameLayout android:id="@+id/content" />',
    '    <com.google.android.material.bottomnavigation.BottomNavigationView android:id="@+id/nav" />',
    "</androidx.coordinatorlayout.widget.CoordinatorLayout>",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(quiet), []);

  assert.deepStrictEqual(drawerLines("<FrameLayout>\n  <!-- <androidx.drawerlayout.widget.DrawerLayout /> -->\n</FrameLayout>\n"), []);
});

test("drawer-nav catches the Android menu drawable on a View toolbar (issue #724)", () => {
  const drawerLines = (src, file) =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);
  const toolbar = (icon) => `<androidx.appcompat.widget.Toolbar\n  android:id="@+id/toolbar"\n  app:navigationIcon="${icon}" />\n`;
  for (const name of ["ic_menu_24", "ic_menu", "menu", "baseline_menu_24", "ic_baseline_menu_24", "outline_menu_24", "twotone_menu_20"]) {
    assert.deepStrictEqual(drawerLines(toolbar(`@drawable/${name}`), "activity_main.xml"), [3], name);
  }
  assert.deepStrictEqual(drawerLines("binding.toolbar.setNavigationIcon(R.drawable.ic_baseline_menu_24)\n", "MainActivity.kt"), [1]);
  assert.deepStrictEqual(drawerLines("toolbar.setNavigationIcon(R.drawable.ic_menu_24)\n", "MainActivity.kt"), [1]);

  // Other drawables and menu resources stay quiet.
  for (const ref of ["@drawable/ic_menu_book_24", "@drawable/ic_more_vert_24", "@drawable/menu_background", "@menu/main_menu"]) {
    assert.deepStrictEqual(drawerLines(toolbar(ref), "activity_main.xml"), [], ref);
  }
  assert.deepStrictEqual(drawerLines("toolbar.inflateMenu(R.menu.main_menu)\n", "MainActivity.kt"), []);
  assert.deepStrictEqual(drawerLines("toolbar.setNavigationIcon(R.drawable.ic_menu_open_24)\n", "MainActivity.kt"), []);
});

test("drawer-nav catches React Native's DrawerLayoutAndroid (issue #463)", () => {
  const drawerLines = (src, file = "Drawer.tsx") =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  const flagged = [
    'import { DrawerLayoutAndroid, Text } from "react-native";',
    "export const Home = () => (",
    '  <DrawerLayoutAndroid drawerWidth={300} renderNavigationView={() => <Text>Inbox</Text>}>',
    "    <Text>Home</Text>",
    "  </DrawerLayoutAndroid>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(flagged), [3]);

  const importOnly = [
    'import { DrawerLayoutAndroid, Text, View } from "react-native";',
    "export const Home = () => <View><Text>Home</Text></View>;",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(importOnly), []);

  const typeOnly = [
    'import { useRef } from "react";',
    'import type { DrawerLayoutAndroid } from "react-native";',
    "export const useDrawer = () => useRef<DrawerLayoutAndroid>(null);",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(typeOnly), []);
  assert.deepStrictEqual(drawerLines('const ref = useRef <DrawerLayoutAndroid>(null);\n'), []);
  assert.deepStrictEqual(drawerLines('const ref = useRef<DrawerLayoutAndroid | null>(null);\n'), []);
  assert.deepStrictEqual(drawerLines('<DrawerLayoutAndroid\n  ref={drawer}\n  renderNavigationView={nav}>\n</DrawerLayoutAndroid>\n'), [1]);
  assert.deepStrictEqual(drawerLines('<View>Hello<DrawerLayoutAndroid /></View>\n'), [1]);

  assert.deepStrictEqual(drawerLines("// <DrawerLayoutAndroid drawerWidth={300} />\n"), []);
});

test("drawer-nav catches the Drawer from react-native-drawer-layout (issue #745)", () => {
  const drawerLines = (src, kind = "mobile") =>
    scanSource(src, "App.tsx", { kind }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);

  // Reported once, at the import: named, aliased, namespace, and on universal too.
  const named = [
    'import { Drawer } from "react-native-drawer-layout";',
    "export const App = () => (",
    "  <Drawer open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} renderDrawerContent={() => <SideMenu />}>",
    "    <Home />",
    "  </Drawer>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(drawerLines(named), [1]);
  assert.deepStrictEqual(drawerLines(named, "universal"), [1]);
  assert.deepStrictEqual(drawerLines('import { Drawer as SideDrawer } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines("import * as DrawerLayout from 'react-native-drawer-layout';\n"), [1]);

  // Other Drawers are bottom sheets or side panels on the web, and stay quiet.
  assert.deepStrictEqual(drawerLines('import { Drawer } from "vaul";\n<Drawer.Root><Drawer.Content /></Drawer.Root>\n'), []);
  assert.deepStrictEqual(drawerLines('import Drawer from "@mui/material/Drawer";\n<Drawer open={open} onClose={close} />\n'), []);
  assert.deepStrictEqual(drawerLines('import { Drawer } from "react-native-drawer-layout-extra";\n'), []);

  // A file that only reads the drawer's gesture or progress works with a drawer set up elsewhere.
  assert.deepStrictEqual(drawerLines("import {DrawerGestureContext} from 'react-native-drawer-layout'\n"), []);
  assert.deepStrictEqual(drawerLines('import { useDrawerProgress, type DrawerProps } from "react-native-drawer-layout";\n'), []);
  assert.deepStrictEqual(drawerLines('import { DrawerGestureContext, Drawer } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines('import DrawerLayout, { useDrawerProgress } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines('import { importantFlag, DrawerGestureContext } from "react-native-drawer-layout";\n'), []);
  assert.deepStrictEqual(drawerLines('export { DrawerGestureContext } from "react-native-drawer-layout";\n'), []);
  assert.deepStrictEqual(drawerLines('import { Drawer as TiroirÉ } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines('import { default as Layout } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines('import { "Drawer" as Layout } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines('export { Drawer as "side-drawer" } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines('import type, { useDrawerProgress } from "react-native-drawer-layout";\n'), [1]);
  assert.deepStrictEqual(drawerLines('import type { DrawerProps } from "react-native-drawer-layout";\n'), []);
});

test("decorative-pulse does not read a percent sign after a loop class", () => {
  const lines = (src) => scanSource(src, "A.tsx", { kind: "web" }).filter((f) => f.rule === "decorative-pulse").map((f) => f.line);
  // animate-pulse% is not the loop utility; the class ends after the word.
  assert.deepStrictEqual(lines('<div className="animate-pulse%">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="animate-pulse">a</div>\n'), [1]);
  assert.deepStrictEqual(lines('<span className="animate-ping%">a</span>\n'), []);
  assert.deepStrictEqual(lines('<span className="animate-ping">a</span>\n'), [1]);
});

test("decorative-pulse does not read a percent sign after an arbitrary loop", () => {
  const lines = (src) => scanSource(src, "A.tsx", { kind: "web" }).filter((f) => f.rule === "decorative-pulse").map((f) => f.line);
  // animate-[…_infinite]% is not the arbitrary loop; the value ends at the bracket.
  assert.deepStrictEqual(lines('<div className="animate-[pulse_2s_infinite]%">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="animate-[pulse_2s_infinite]">a</div>\n'), [1]);
});

test("decorative-pulse reads a Tailwind @apply line in a stylesheet", () => {
  const lines = (src, file = "app.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "decorative-pulse").map((f) => f.line);
  assert.deepStrictEqual(lines(".skel {\n  @apply animate-pulse;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".badge {\n  @apply animate-bounce;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".dot {\n  @apply animate-ping;\n}\n"), [2]);
  // A skeleton keeps its pulse, by class name or by its neutral shape.
  assert.deepStrictEqual(lines(".skeleton-card {\n  @apply animate-pulse;\n}\n"), []);
  assert.deepStrictEqual(lines(".a {\n  @apply animate-pulse bg-gray-200;\n}\n"), []);
  // Another utility on the same line is not a loop.
  assert.deepStrictEqual(lines(".a {\n  @apply transition-all;\n}\n"), []);
});

test("decorative-pulse flags animate-bounce and looping CSS keyframe badges, not spinners (issue #383)", () => {
  const pulse = (src, file) => scanSource(src, file).filter((f) => f.rule === "decorative-pulse").map((f) => f.rule);
  // A js file reads its <style> block and css/styled templates like plain css (issue #1763).
  const lineOf = (src, file) => scanSource(src, file).filter((f) => f.rule === "decorative-pulse").map((f) => f.line);
  const jsx = (body) => `export default function Badge() {\n  return (\n    <span className="badge">\n      New\n      <style jsx>{\`\n        ${body}\n      \`}</style>\n    </span>\n  );\n}\n`;
  assert.deepStrictEqual(lineOf(jsx(".badge {\n          animation: pulse 2s infinite;\n        }"), "Badge.tsx"), [6]);
  assert.deepStrictEqual(lineOf('import styled from "styled-components";\n\nexport const Badge = styled.span`\n  animation: pulse 2s infinite;\n`;\n', "Styled.tsx"), [3]);
  assert.deepStrictEqual(lineOf(jsx(".badge {\n          animation: spin 1s linear infinite;\n        }"), "Badge.tsx"), []);
  assert.deepStrictEqual(lineOf(jsx(".skeleton {\n          animation: pulse 2s infinite;\n        }"), "Badge.tsx"), []);
  assert.deepStrictEqual(lineOf('export const Spin = styled.span`\n  animation: spin 1s linear infinite;\n`;\n', "Styled.tsx"), []);
  // Tailwind bounce is reported like ping, guarded or not.
  assert.deepStrictEqual(pulse('<span className="animate-bounce rounded-full bg-indigo-500">New</span>', "a.tsx"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse('<span className="motion-safe:animate-bounce rounded-full bg-indigo-500">New</span>', "a.tsx"), ["decorative-pulse"]);
  // Svelte class:animate-* and Angular [class.animate-*] count too (#1651).
  assert.deepStrictEqual(pulse('<span class:animate-bounce={unread > 0} class="rounded-full bg-red-500">{unread}</span>\n', "Badge.svelte"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse('<span class:animate-ping={live} />\n', "Dot.svelte"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse('<span class:animate-pulse={live} class="bg-red-500" />\n', "Dot.svelte"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse('<span [class.animate-bounce]="unread > 0" class="rounded-full bg-red-500">{{ unread }}</span>\n', "badge.component.html"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse('<div class:animate-pulse={loading} class="h-4 w-32 rounded bg-gray-200" />\n', "Card.svelte"), []);
  assert.deepStrictEqual(pulse('<Skeleton class:animate-pulse={loading} />\n', "Card.svelte"), []);
  // A looping CSS animation on a decorative keyframe is reported in css, guarded or not.
  const badge = ".badge { animation: pulse 2s infinite; }\n@keyframes pulse { 50% { opacity: .5; } }\n";
  assert.deepStrictEqual(pulse(badge, "a.css"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse(`@media (prefers-reduced-motion: reduce) { .badge { animation: none; } }\n${badge}`, "a.css"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse(".arrow { animation: bounce 1s ease-in-out infinite; }\n", "a.scss"), ["decorative-pulse"]);
  // Loaders and spinners stay quiet, and a finite animation is not looping.
  assert.deepStrictEqual(pulse(".spinner { animation: spin 1s linear infinite; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".loader { animation: pulse 1s infinite; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: pulse 2s 1; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse('<span className="animate-spin rounded-full" />', "a.tsx"), []);
  // In html, only a <style> block is CSS: an object literal in a script is not a rule.
  assert.deepStrictEqual(pulse("<script>const dot = { animation: 'pulse 1s infinite' };</script>\n", "a.html"), []);
  assert.deepStrictEqual(pulse("<style>.badge { animation: pulse 2s infinite; }</style>\n", "a.html"), ["decorative-pulse"]);
  // The keyword is the keyframe that runs: animation-name beats a selector like .pulse-dot.
  assert.deepStrictEqual(pulse(".pulse-dot { animation-name: fade; animation-iteration-count: infinite; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".dot { animation-name: pulse; animation-iteration-count: infinite; }\n", "a.css"), ["decorative-pulse"]);
  // Keywords match whole words: pingback and glowing are not ping or glow.
  assert.deepStrictEqual(pulse(".x { animation: pingback 1s infinite; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".x { animation: glowing 1s infinite; }\n", "a.css"), []);
  // Only complete CSS properties count; custom properties are not animations.
  assert.deepStrictEqual(pulse(".badge { --animation: pulse 1s infinite; }\n", "a.css"), []);
  // Resolve shorthand and longhand overrides in declaration order and by importance.
  assert.deepStrictEqual(pulse(".badge { animation: pulse 1s infinite; animation-iteration-count: 1 ! important; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: pulse 1s infinite; animation-iteration-count: 1 !/* CSS comment */important; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: pulse 1s infinite; animation-iteration-count: 1; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation-name: fade; animation: bounce 1s infinite; }\n", "a.css"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse(".badge { animation: pulse 1s infinite; animation-iteration-count: 1 !important; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: pulse 1s infinite !important; animation-iteration-count: 1; }\n", "a.css"), ["decorative-pulse"]);
  // Each comma-separated shorthand item owns its own keyframe name and count.
  assert.deepStrictEqual(pulse(".badge { animation: pulse 1s 1, fade 1s infinite; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: pulse 1s infinite, fade 1s 1; }\n", "a.css"), ["decorative-pulse"]);
  // Loader keyframe names are excluded even when applied to a non-loader selector.
  assert.deepStrictEqual(pulse(".busy { animation: loader-pulse 1s infinite; }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".loader, .badge { animation: pulse 1s infinite; }\n", "a.css"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse(".loader, .skeleton { animation: pulse 1s infinite; }\n", "a.css"), []);
  // Tailwind v4 theme variables name the same looping keyframes (issue #1567).
  assert.deepStrictEqual(pulse(".live-dot { animation: var(--animate-ping); }\n", "a.css"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse(".badge { animation: var(--animate-pulse); }\n", "a.css"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse(".arrow { animation: var( --animate-bounce ); }\n", "a.css"), ["decorative-pulse"]);
  // Loading selectors keep them quiet, and spin or other custom properties stay quiet.
  assert.deepStrictEqual(pulse(".skeleton { animation: var(--animate-pulse); }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".spinner { animation: var(--animate-ping); }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".loader { animation: var(--animate-bounce); }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".spinner { animation: var(--animate-spin); }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: var(--my-animation); }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: var(--animate-ping-slow); }\n", "a.css"), []);
  // Custom property names are case-sensitive: --animate-PING is not Tailwind's
  // --animate-ping, while the var() function name itself is case-insensitive.
  assert.deepStrictEqual(pulse(".badge { animation: var(--animate-PING); }\n", "a.css"), []);
  assert.deepStrictEqual(pulse(".badge { animation: VAR(--animate-ping); }\n", "a.css"), ["decorative-pulse"]);
});

test("decorative-pulse reads a Tailwind arbitrary animate-[...] value that names a looping keyframe (issue #1202)", () => {
  const lines = (src, file = "Status.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "decorative-pulse").map((f) => f.line);
  // The keyframe named first in the arbitrary value is the same loop as the named class.
  assert.deepStrictEqual(lines('<span className="animate-[ping_1s_cubic-bezier(0,0,0.2,1)_infinite] rounded-full bg-green-400" />\n'), [1]);
  assert.deepStrictEqual(lines('<Badge className="animate-[pulse_2s_ease-in-out_infinite]">New</Badge>\n'), [1]);
  assert.deepStrictEqual(lines('<span className="animate-[bounce_1s_infinite]">↓</span>\n'), [1]);
  assert.deepStrictEqual(lines(".badge {\n  @apply animate-[ping_1s_infinite];\n}\n", "app.css"), [2]);
  // A spinner stays quiet, and so does a skeleton marked as loading, by role or by its neutral shape.
  assert.deepStrictEqual(lines('<div className="animate-[spin_1s_linear_infinite]" />\n'), []);
  assert.deepStrictEqual(lines('<div className="animate-[pulse_2s_infinite] h-4 w-32 rounded bg-gray-200" aria-busy="true" />\n'), []);
  assert.deepStrictEqual(lines(".a {\n  @apply animate-[pulse_2s_infinite] bg-gray-200;\n}\n", "app.css"), []);
  // A keyframe that only starts with the word is not the loop: pingback is not ping.
  assert.deepStrictEqual(lines('<span className="animate-[pingback_1s_infinite]" />\n'), []);
  // A finite count runs once, like the CSS ".badge { animation: pulse 2s 1; }" case: not a loop.
  assert.deepStrictEqual(lines('<span className="animate-[pulse_2s_1] rounded-full bg-green-400" />\n'), []);
  assert.deepStrictEqual(lines(".badge {\n  @apply animate-[ping_1s_3];\n}\n", "app.css"), []);
  // Infinite in another animation of the same value does not make the pulse loop.
  assert.deepStrictEqual(lines('<span className="animate-[pulse_2s_1,spin_1s_infinite]" />\n'), []);
  // "infinite" may come right after the keyframe, and a later animation in the value may be the loop.
  assert.deepStrictEqual(lines('<span className="animate-[pulse_infinite_2s]" />\n'), [1]);
  assert.deepStrictEqual(lines('<span className="animate-[pulse_2s_1,bounce_1s_infinite]" />\n'), [1]);
  assert.deepStrictEqual(lines(".badge {\n  @apply animate-[fade_1s_cubic-bezier(0,0,0.2,1),ping_1s_infinite];\n}\n", "app.css"), [2]);
  // A pulse mixed with a bounce is not a skeleton, even on a neutral shape: both rules read it.
  const mixed = '<div className="animate-[pulse_2s_infinite,bounce_1s_infinite] h-4 w-32 bg-gray-200" />\n';
  assert.deepStrictEqual(lines(mixed), [1]);
  assert.deepStrictEqual(scanSource(mixed, "Status.tsx", { kind: "web" }).map((f) => f.rule).filter((r) => r === "reduced-motion"), ["reduced-motion"]);
  // Commas inside cubic-bezier(...) are not a second animation: a pulse-only skeleton stays quiet.
  assert.deepStrictEqual(lines('<div className="animate-[pulse_2s_cubic-bezier(0.4,0,0.6,1)_infinite] h-4 w-32 bg-gray-200" />\n'), []);
});

test("blankComments preserves protocol-relative CSS URLs without treating SCSS line comments as URLs", () => {
  const pulse = (src, file) => scanSource(src, file).filter((f) => f.rule === "decorative-pulse").map((f) => f.rule);
  const css = ".asset{background:url(//cdn.example/a//b.svg)}.badge{animation:pulse 1s infinite}";
  assert.deepStrictEqual(pulse(css, "a.css"), ["decorative-pulse"]);
  assert.deepStrictEqual(pulse(`<style>${css}</style>`, "a.html"), ["decorative-pulse"]);

  const commented = ".badge { // animation: pulse 1s infinite\n  color: red; }\n";
  assert.deepStrictEqual(pulse(commented, "a.scss"), []);
  assert.ok(!blankComments(commented, "css").includes("animation: pulse"));
});

test("blankComments keeps a // inside an unquoted url(...) such as a data URI", () => {
  const rules = (src, file) => scanSource(src, file).filter((f) => f.rule === "transition-all").map((f) => f.rule);
  const css = "a{background:url(data:image/png;base64,iVBOR//8AAA);transition:all 1s}";
  assert.deepStrictEqual(rules(css, "a.css"), ["transition-all"]);
  assert.deepStrictEqual(rules(`<style>${css}</style>`, "a.html"), ["transition-all"]);
  assert.deepStrictEqual(rules("a{background:url(a/b//BBB);transition:all 1s}", "a.scss"), ["transition-all"]);
  // Quiet: a real line comment after the url(...) is closed still blanks, and so does a quoted-url line.
  assert.ok(!blankComments("a{background:url(x.png); // transition: all 1s\n}", "css").includes("transition"));
  assert.deepStrictEqual(rules('a{background:url("a//b.png");transition:all 1s}', "a.css"), ["transition-all"]);
  // Quiet: a JS URL( call in <script> is not a CSS url(), so its trailing comment still blanks.
  assert.ok(!blankComments("<script>\nconst u = new URL(path, // note\n  base);\n</script>\n", "web").includes("note"));
});

test("status-dot reads antd's Badge status dot", () => {
  const rulesFor = (src) => scanSource(src, "Inbox.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<Badge status="success" text="Online" />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Badge status="processing" />\n'), ["status-dot"]);
  // A count badge is a number, not the dot.
  assert.deepStrictEqual(rulesFor("<Badge count={5}>\n"), []);
  // MUI's variant="dot" and Chakra's boxSize={2} + full radius are the same dot.
  assert.deepStrictEqual(rulesFor('<Badge variant="dot" color="success" />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Box boxSize={2} borderRadius="full" bg="green.500" />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Box sx={{ width: 8, aspectRatio: 1, borderRadius: "50%" }} />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Box sx={{ width: 8, aspectRatio: "1 / 1", borderRadius: "50%" }} />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Box sx={{ width: 8, aspectRatio: "2 / 1", borderRadius: "50%" }} />\n'), []);
  assert.deepStrictEqual(rulesFor("<Badge badgeContent={4} />\n"), []);
  assert.deepStrictEqual(rulesFor('<Box boxSize={10} borderRadius="full" bg="green.500" />\n'), []);
  // antd's own stylesheet spells the dot as a class.
  assert.deepStrictEqual(rulesFor('<span className="ant-badge-status-dot ant-badge-status-success" />\n'), ["status-dot"]);
  // PrimeVue spells the same dot as .p-badge-dot.
  assert.deepStrictEqual(rulesFor('<span className="p-badge-dot" />\n'), ["status-dot"]);
  // Element Plus draws the same dot as .el-badge__content.
  assert.deepStrictEqual(rulesFor('<span className="el-badge__content" />\n'), ["status-dot"]);
  // Quasar's <q-badge dot /> is the dot with no text on it.
  assert.deepStrictEqual(rulesFor('<q-badge dot color="green" />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor("<q-badge>3</q-badge>\n"), []);
  // Vuetify spells it <v-badge dot />.
  assert.deepStrictEqual(rulesFor('<v-badge dot color="green" />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<v-badge content="3" />\n'), []);
  // Mantine spells it <Indicator dot />.
  assert.deepStrictEqual(rulesFor('<Indicator dot color="green" />\n'), ["status-dot"]);
  // Ant Design, Naive UI and Element Plus spell the dot prop directly on Badge / el-badge.
  assert.deepStrictEqual(rulesFor('<Badge dot><BellOutlined /></Badge>\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<n-badge dot processing />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<a-badge dot />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<el-badge is-dot><span>Notifications</span></el-badge>\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Badge dot={false} />\n'), []);
  assert.deepStrictEqual(rulesFor('<el-badge :is-dot="false" />\n'), []);
  // Mantine also writes the dot with a size (issue #1056 follow-up).
  assert.deepStrictEqual(rulesFor('<Indicator size={8} />\n'), ["status-dot"]);
  // A label, children or a large size make it a count bubble, not a dot.
  assert.deepStrictEqual(rulesFor('<Indicator label="3" size={8} />\n'), []);
  assert.deepStrictEqual(rulesFor('<Indicator size={8}><Avatar /></Indicator>\n'), []);
  assert.deepStrictEqual(rulesFor('<Indicator size={20} />\n'), []);
  // daisyUI writes the dot as a tiny badge in a status color.
  assert.deepStrictEqual(rulesFor('<span className="badge badge-xs badge-success"></span>\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<span className="badge badge-success badge-xs"></span>\n'), ["status-dot"]);
  // A regular badge, or one without the status color, is not a dot.
  assert.ok(!rulesFor('<span className="badge badge-xs"></span>\n').includes("status-dot"));
  assert.ok(!rulesFor('<span className="badge badge-success">New</span>\n').includes("status-dot"));
  assert.ok(!rulesFor('<span className="badge badge-xs badge-primary">3</span>\n').includes("status-dot"));
  // The classes are matched whole: a longer token is a different class (#1271 review).
  assert.ok(!rulesFor('<span className="badge-xs-extra badge-success-cont"></span>\n').includes("status-dot"));
  assert.deepStrictEqual(rulesFor('<Indicator label="3" />\n'), []);
  // Chakra's string spellings of the same dot.
  assert.deepStrictEqual(rulesFor('<Circle size="8px" bg="green.500" />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Box w="8px" h="8px" borderRadius="full" bg="green.500" />\n'), ["status-dot"]);
  assert.deepStrictEqual(rulesFor('<Box w="48px" bg="green.500" />\n'), []);
  assert.deepStrictEqual(rulesFor('<Circle size="8px" />\n'), []);
  assert.deepStrictEqual(rulesFor('<span className="status-dot" />\n'), []);
  assert.deepStrictEqual(rulesFor('<span className="p-badge" />\n'), []);
});

test("status-dot catches plain CSS dots in stylesheets and style blocks", () => {
  const dots = (src, file) => scanSource(src, file).filter((f) => f.rule === "status-dot").length;
  const css = ".dot { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; }";
  for (const file of ["a.css", "a.scss", "a.less"]) assert.ok(dots(css, file) === 1, `missed ${file}`);
  const vue = '<template><span class="x" /></template>\n<style scoped>.dot { width: 6px; height: 6px; border-radius: 50%; }</style>';
  assert.ok(dots(vue, "C.vue") === 1, "missed Vue style block");
  assert.ok(dots(".dot { width: 0.5rem; height: 0.5rem; border-radius: 9999px; }", "a.css") === 1, "missed rem dot");
});

test("status-dot reads a js file's style block (issue #1779)", () => {
  const lines = (src) => scanSource(src, "A.tsx", { kind: "web" }).filter((f) => f.rule === "status-dot").map((f) => f.line);
  const css = ".dot { width: 8px; height: 8px; border-radius: 9999px; background: #22c55e; }";
  // A <style> block and a <style jsx> block are stylesheets in a js file.
  assert.deepStrictEqual(lines("<style>" + css + "</style>\n"), [1]);
  assert.deepStrictEqual(lines("<style jsx>{`" + css + "`}</style>\n"), [1]);
  // The styled template still reports, and a plain element stays quiet.
  assert.deepStrictEqual(lines("const A = styled.div`" + css + "`;\n"), [1]);
  assert.deepStrictEqual(lines("const Dot = styled.span`width: 8px; height: 8px; border-radius: 50%; background: #22c55e;`;\nconst X = () => <style>{`.a { color: red; }`}</style>;\n"), [1]);
  assert.deepStrictEqual(lines("<div>x</div>\n"), []);
});

test("status-dot reads a Tailwind @apply dot in a stylesheet", () => {
  const lines = (src, file = "app.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "status-dot").map((f) => f.line);
  assert.deepStrictEqual(lines(".dot {\n  @apply h-2 w-2 rounded-full bg-green-500;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".dot {\n  @apply size-2 rounded-full bg-emerald-500;\n}\n"), [2]);
  // A spinner, a dot with no round class, and a larger round element stay quiet.
  assert.deepStrictEqual(lines(".spinner {\n  @apply animate-spin size-2 rounded-full;\n}\n"), []);
  assert.deepStrictEqual(lines(".a {\n  @apply h-2 w-2 bg-green-500;\n}\n"), []);
  assert.deepStrictEqual(lines(".a {\n  @apply h-10 w-10 rounded-full bg-green-500;\n}\n"), []);
});

test("status-dot reads JS style objects with quoted sizes and percent radii (issue #578)", () => {
  const dots = (src, file) => scanSource(src, file).filter((f) => f.rule === "status-dot").length;
  assert.ok(dots('<span style={{ width: 8, height: 8, borderRadius: "50%", background: "#22c55e" }} />\n', "StatusRow.tsx") === 1);
  assert.ok(dots('<span style={{ width: "8px", height: "8px", borderRadius: 4, background: "#22c55e" }} />\n', "StatusRow.tsx") === 1);
  assert.ok(dots("<span style={{ width: 8, height: 8, borderRadius: 4, background: \"#22c55e\" }} />\n", "StatusRow.tsx") === 1);
  assert.ok(dots("<span :style=\"{ width: '0.5rem', height: '0.5rem', borderRadius: '50%' }\" />\n", "StatusRow.vue") === 1);
  assert.ok(dots('<Box sx={{ width: "8px", height: "8px", borderRadius: "4px", bgcolor: "success.main" }} />\n', "StatusRow.tsx") === 1);
  assert.ok(dots('<span style={{ "width": 8, "height": 8, "borderRadius": "50%" }} />\n', "StatusRow.tsx") === 1);

  assert.strictEqual(dots('<span style={{ width: 40, height: 40, borderRadius: "50%" }} />\n', "StatusRow.tsx"), 0);
  assert.strictEqual(dots('<span style={{ width: 8, height: 8, borderRadius: "2px" }} />\n', "StatusRow.tsx"), 0);
  assert.strictEqual(dots('<span style={{ width: "8px", height: "10px", borderRadius: "50%" }} />\n', "StatusRow.tsx"), 0);
  assert.ok(dots('<View style={{ height: 40, flexDirection: "row" }}>\n  <View style={{ width: 8, height: "8px", borderRadius: "50%" }} />\n</View>\n', "StatusRow.tsx") === 1);
});

test("status-dot reads static dimensions in tagged CSS templates (issue #621)", () => {
  const lines = (src) => scanSource(src, "Dot.tsx").filter((f) => f.rule === "status-dot").map((f) => f.line);
  assert.deepStrictEqual(lines([
    'const Dot = styled.span`',
    '  width: 8px;',
    '  height: 8px;',
    '  border-radius: 50%;',
    '  background: #22c55e;',
    '`;',
  ].join("\n")), [2]);
  assert.deepStrictEqual(lines([
    'const Dot = styled(Component)`height: 8px; width: 8px; border-radius: 4px;`;',
    'const dot = css`',
    '  width: 8px; height: 8px; border-radius: 50%;',
    '  background: ${({ active }) => active ? "green" : "gray"};',
    '`;',
    'const DotWithTemplateColor = styled("span")`',
    '  color: ${() => `rgb(${red}, 0, 0)`};',
    '  width: 8px; height: 8px; border-radius: 50%;',
    '`;',
  ].join("\n")), [1, 3, 8]);
  assert.deepStrictEqual(lines([
    'const Dot = styled.span<{ active: boolean; }>`width: 8px; height: 8px; border-radius: 50%;`;',
    'const A = css`color: ${"`"};`; const B = css`width: 8px; height: 8px; border-radius: 50%;`;',
  ].join("\n")), [1, 2]);
  assert.deepStrictEqual(lines([
    'const Dot = styled.div`',
    '  ${({ active }) => active && css`',
    '    width: 8px; height: 8px; border-radius: 50%;',
    '  `}',
    '`;',
  ].join("\n")), [3]);
  assert.deepStrictEqual(lines([
    'const css = 0, other = 0;',
    'const compare = css<other;',
    'const result = other > `width: 8px; height: 8px; border-radius: 50%;`;',
  ].join("\n")), []);
  assert.deepStrictEqual(lines([
    'const Avatar = styled.img`width: 24px; height: 24px; border-radius: 50%;`;',
    'const Square = styled.span`width: 8px; height: 8px;`;',
    'const Dynamic = styled.span`width: ${size}px; height: 8px; border-radius: 50%;`;',
    'const Radius = css`width: 8px; height: 8px; border-radius: ${rounding};`;',
    'const Copy = `width: 8px; height: 8px; border-radius: 50%;`;',
    'const Hover = styled.span`width: 8px; height: 8px; &:hover { border-radius: 50%; }`;',
  ].join("\n")), []);
  assert.deepStrictEqual(lines([
    "const Reviews = () => <p>Our customers' reviews</p>;",
    'const Quote = () => <p>She said "hi</p>;',
    'const Dot = styled.span`width: 8px; height: 8px; border-radius: 50%;`;',
  ].join("\n")), [3]);
});

test("status-dot catches Tailwind arbitrary pixel sizes", () => {
  const dots = (src, file) => scanSource(src, file).filter((f) => f.rule === "status-dot").length;
  assert.ok(dots('<span className="w-[6px] h-[6px] rounded-full bg-emerald-400" />', "a.tsx") === 1);
  assert.ok(dots('<span className="size-[8px] rounded-full" />', "a.tsx") === 1);
  // rem is read at 16px per rem, so these are the 8px and 6px dots
  assert.strictEqual(dots('<span className="size-[0.5rem] rounded-full bg-emerald-500" />', "a.tsx"), 1);
  assert.strictEqual(dots('<span className="h-[0.375rem] w-[0.375rem] rounded-full bg-emerald-500" />', "a.tsx"), 1);
  // a larger rem circle and a rem spinner stay quiet
  assert.strictEqual(dots('<span className="size-[2rem] rounded-full bg-emerald-500" />', "a.tsx"), 0);
  assert.strictEqual(dots('<span className="size-[0.5rem] rounded-full animate-spin" />', "a.tsx"), 0);
});

test("status-dot stays quiet for larger round elements and non-round shapes", () => {
  const dots = (src, file) => scanSource(src, file).filter((f) => f.rule === "status-dot").length;
  assert.strictEqual(dots(".avatar { width: 40px; height: 40px; border-radius: 50%; }", "a.css"), 0);
  assert.strictEqual(dots(".box { width: 8px; height: 8px; border-radius: 2px; }", "a.css"), 0);
  assert.strictEqual(dots(".dot { width: 1rem; height: 1rem; border-radius: 9999px; }", "a.css"), 0);
  assert.strictEqual(dots('<span className="w-[40px] h-[40px] rounded-full" />', "a.tsx"), 0);
});

test("status-dot reads no dot size from a fraction or a min-/max- bound in a Tailwind class string", () => {
  const dots = (src) => scanSource(src, "a.tsx").filter((f) => f.rule === "status-dot").length;
  // A fraction is a share of the parent, and min-w-2 only bounds a count badge that grows with its text.
  assert.strictEqual(dots('<div className="absolute left-1/2 top-1/2 h-1/2 w-1/2 rounded-full bg-primary/20" />'), 0);
  assert.strictEqual(dots('<div className="h-2/3 w-2/3 rounded-full bg-muted" />'), 0);
  assert.strictEqual(dots('<span className="size-1/2 rounded-full bg-muted" />'), 0);
  assert.strictEqual(dots('<span className="flex min-h-2 min-w-2 rounded-full bg-red-500 px-1 text-xs">{count}</span>'), 0);
  assert.strictEqual(dots('<span className="max-h-3 max-w-3 rounded-full bg-red-500" />'), 0);
  // The small sizes themselves are still dots, decimal or with a variant.
  assert.strictEqual(dots('<span className="h-2 w-2 rounded-full bg-green-500" />'), 1);
  assert.strictEqual(dots('<span className="h-1.5 w-1.5 rounded-full bg-green-500" />'), 1);
  assert.strictEqual(dots('<span className="h-2.5 w-2.5 rounded-full bg-green-500" />'), 1);
  assert.strictEqual(dots('<span className="size-2 rounded-full bg-green-500" />'), 1);
  assert.strictEqual(dots('<span className="md:h-2 md:w-2 rounded-full bg-green-500" />'), 1);
});

test("status-dot reads a Compose dot shaped with RoundedCornerShape(50) (issue #1133)", () => {
  const lines = (src) => scanSource(src, "Status.kt", { kind: "mobile" }).filter((f) => f.rule === "status-dot").map((f) => f.line);
  for (const src of [
    "Box(Modifier.size(8.dp).clip(RoundedCornerShape(50)).background(Color.Green))\n",
    "Box(Modifier.size(8.dp).background(Color.Green, RoundedCornerShape(percent = 50)))\n",
    "Box(Modifier.size(8.dp).background(Color.Green, RoundedCornerShape( 50 )))\n",
    "Box(Modifier.size(8.dp).background(Color.Green, CircleShape))\n",
  ]) assert.deepStrictEqual(lines(src), [1], src);
  // A big circle, a small box with small corners, and other percentages are not a status dot.
  for (const src of [
    "Box(Modifier.size(48.dp).clip(RoundedCornerShape(50)).background(Color.Green))\n",
    "Box(Modifier.size(8.dp).background(Color.Green, RoundedCornerShape(2.dp)))\n",
    "Box(Modifier.size(8.dp).background(Color.Green, RoundedCornerShape(percent = 25)))\n",
    "Box(Modifier.size(8.dp).background(Color.Green, RoundedCornerShape(500)))\n",
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("status-dot catches an Android oval drawable sized as a dot in XML (issue #723)", () => {
  const lines = (src, file = "bg_status_dot.xml") => scanSource(src, file).filter((f) => f.rule === "status-dot").map((f) => f.line);

  // The View-system dot: an oval <shape> whose <size> is square and 3dp..12dp, reported on the <shape> line.
  assert.deepStrictEqual(lines('<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval">\n  <size android:width="8dp" android:height="8dp" />\n  <solid android:color="#22C55E" />\n</shape>\n'), [1]);
  // Endpoints are inclusive, and attribute order does not matter.
  assert.deepStrictEqual(lines('<shape android:shape="oval">\n  <size android:width="3dp" android:height="3dp" />\n</shape>\n'), [1]);
  assert.deepStrictEqual(lines('<shape android:shape="oval">\n  <size android:height="12dp" android:width="12dp" />\n</shape>\n'), [1]);

  // Neighbours stay quiet: an avatar placeholder, an 8dp rectangle, an oval that fills its view, and an 8dp x 4dp ellipse.
  assert.deepStrictEqual(lines('<shape android:shape="oval">\n  <size android:width="40dp" android:height="40dp" />\n  <solid android:color="#D4D4D8" />\n</shape>\n'), []);
  assert.deepStrictEqual(lines('<shape android:shape="rectangle">\n  <size android:width="8dp" android:height="8dp" />\n</shape>\n'), []);
  assert.deepStrictEqual(lines('<shape android:shape="oval">\n  <solid android:color="#22C55E" />\n</shape>\n'), []);
  assert.deepStrictEqual(lines('<shape android:shape="oval">\n  <size android:width="8dp" android:height="4dp" />\n</shape>\n'), []);
});

test("status-dot reads a Compose dot's size and shape from the same call, not a neighbour (issue #1082)", () => {
  const lines = (src) => scanSource(src, "ProfileRow.kt", { kind: "mobile" }).filter((f) => f.rule === "status-dot").map((f) => f.line);
  const avatar = "    Image(painter, contentDescription = null, modifier = Modifier.size(40.dp).clip(CircleShape))\n";
  // A spacer or a small icon next to a round avatar is not a dot.
  assert.deepStrictEqual(lines(`Row(verticalAlignment = Alignment.CenterVertically) {\n${avatar}    Spacer(Modifier.size(8.dp))\n    Text(user.name)\n}\n`), []);
  assert.deepStrictEqual(lines(`Row(verticalAlignment = Alignment.CenterVertically) {\n    Icon(Icons.Default.Verified, contentDescription = null, modifier = Modifier.size(12.dp))\n${avatar}}\n`), []);
  assert.deepStrictEqual(lines(`Row(verticalAlignment = Alignment.CenterVertically) {\n${avatar}    Spacer(Modifier.width(8.dp))\n    Text(user.name)\n}\n`), []);
  // The real dot still reports, whatever order the modifiers come in, on a multi-line chain, or with the shape as a Surface argument.
  assert.deepStrictEqual(lines("Row {\n    Box(Modifier.size(8.dp).background(Color.Green, CircleShape))\n    Text(\"Online\")\n}\n"), [2]);
  assert.deepStrictEqual(lines("Row {\n    Box(Modifier.size(8.dp).clip(CircleShape).background(Color.Green))\n    Text(\"Online\")\n}\n"), [2]);
  assert.deepStrictEqual(lines("Box(\n    modifier = Modifier\n        .size(8.dp)\n        .clip(CircleShape)\n        .background(Color.Green),\n)\n"), [3]);
  assert.deepStrictEqual(lines(`Row {\n${avatar}    Box(Modifier.background(Color.Green, CircleShape).size(8.dp))\n}\n`), [3]);
  assert.deepStrictEqual(lines("Surface(shape = CircleShape, color = Color.Green, modifier = Modifier.size(8.dp)) {}\n"), [1]);
});

test("status-dot reads a Flutter circle's width from its own widget, not a spacer next to it (issue #726)", () => {
  const lines = (src) => scanSource(src, "author_row.dart").filter((f) => f.rule === "status-dot").map((f) => f.line);
  const avatar = "  Container(\n    width: 40,\n    height: 40,\n    decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.grey),\n  ),\n";
  // a spacer before or after the 40px circle is not its size
  assert.deepStrictEqual(lines(`Row(children: [\n  const SizedBox(width: 8),\n${avatar}])\n`), []);
  assert.deepStrictEqual(lines(`Row(children: [\n${avatar}  const SizedBox(width: 8),\n])\n`), []);
  // nor is the border width inside the decoration
  assert.deepStrictEqual(lines("Container(\n  width: 40,\n  height: 40,\n  decoration: BoxDecoration(\n    border: Border.all(width: 3),\n    shape: BoxShape.circle,\n  ),\n)\n"), []);
  // the real dot still reports, with the size before or after the decoration or on a wrapping SizedBox
  assert.deepStrictEqual(lines("Container(\n  width: 8,\n  height: 8,\n  decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.green),\n)\n"), [4]);
  assert.deepStrictEqual(lines("Container(\n  decoration: const BoxDecoration(shape: BoxShape.circle),\n  width: 8,\n  height: 8,\n)\n"), [2]);
  assert.deepStrictEqual(lines("SizedBox(\n  width: 8,\n  height: 8,\n  child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle)),\n)\n"), [4]);
  assert.deepStrictEqual(lines("Row(children: [\n  const SizedBox(width: 40),\n  Container(width: 8, height: 8, decoration: BoxDecoration(shape: BoxShape.circle)),\n])\n"), [3]);
});

test("status-dot reads effective declarations within one CSS rule", () => {
  const dots = (src, file) => scanSource(src, file).filter((f) => f.rule === "status-dot").length;

  // Prefixed properties must not supply a dimension.
  assert.strictEqual(dots(".avatar { min-width: 8px; min-height: 8px; width: 40px; height: 40px; border-radius: 50%; }", "a.css"), 0);
  assert.strictEqual(dots('<span className="min-w-[8px] min-h-[8px] w-[40px] h-[40px] rounded-full" />', "a.tsx"), 0);

  // Later declarations win; !important outranks source order.
  assert.strictEqual(dots(".avatar { width: 8px; width: 40px; height: 8px; height: 40px; border-radius: 50%; }", "a.css"), 0);
  assert.strictEqual(dots(".dot { width: 8px !important; width: 40px; height: 8px !important; height: 40px; border-radius: 50%; }", "a.css"), 1);

  // Nested child rules and separate inline attributes cannot combine declarations.
  assert.strictEqual(dots(".box { width: 8px; height: 8px; .child { border-radius: 50%; } }", "a.css"), 0);
  assert.strictEqual(dots('<div style="width:8px;height:8px"><span style="border-radius:50%"></span></div>', "a.html"), 0);

  // Leading-dot decimals and rem radii are measured correctly.
  assert.strictEqual(dots(".dot { width: .5rem; height: .5rem; border-radius: 50%; }", "a.css"), 1);
  assert.strictEqual(dots(".dot { width: 8px; height: 8px; border-radius: 0.25rem; }", "a.css"), 1);

  // Every corner, including slash-separated radii, must be round.
  assert.strictEqual(dots(".dot { width: 8px; height: 8px; border-radius: 4px 4px 0 0; }", "a.css"), 0);
  assert.strictEqual(dots(".dot { width: 8px; height: 8px; border-radius: 50% / 20%; }", "a.css"), 0);
  assert.strictEqual(dots(".dot { width: 8px; height: 8px; border-radius: 50% / 50%; }", "a.css"), 1);

  assert.strictEqual(dots(".avatar { width: 8em; height: 8em; border-radius: 50%; }", "a.css"), 0);
  assert.strictEqual(dots(".dot { width: 8px; height: 8px; border-radius: 50% !important; }", "a.css"), 1);
  assert.strictEqual(dots('<span style="width:8px;height:8px;border-radius:50%"></span>', "a.html"), 1);
  assert.strictEqual(dots("<span style='color:red; width:6px; height:6px; border-radius:50%'></span>", "a.html"), 1);
  assert.strictEqual(dots(`<div style="color:red; width:8px;"></div>\n<span style='color:red; width:8px; height:8px;'></span>\n<span style='color:red; border-radius:50%;'></span>`, "a.html"), 0);
});

test("status-dot flags small Flutter CircleAvatar dots without image or child (issue #560)", () => {
  const lines = (src) => scanSource(src, "status.dart").filter((f) => f.rule === "status-dot").map((f) => f.line);

  // Exact issue repro and boundary radii (1.5 to 6, matching small 3..12 diameter).
  assert.deepStrictEqual(lines([
    "Row(children: [",
    "  CircleAvatar(radius: 4, backgroundColor: Colors.green),",
    '  Text("Online"),',
    "])",
  ].join("\n")), [2]);
  assert.deepStrictEqual(lines([
    "const CircleAvatar(radius: 1.5, backgroundColor: Colors.red),",
    "CircleAvatar(",
    "  backgroundColor: Colors.green,",
    "  radius: 6.0,",
    "),",
    "CircleAvatar(radius: 4, key: const ValueKey('child: ignored'), backgroundColor: Colors.green),",
  ].join("\n")), [1, 2, 6]);
  // Outer avatar is large with a child; only the nested small dot counts, on its own line.
  assert.deepStrictEqual(lines([
    "CircleAvatar(",
    "  radius: 20,",
    "  child: CircleAvatar(radius: 4, backgroundColor: Colors.green),",
    ")",
  ].join("\n")), [3]);

  // Near misses stay quiet: out-of-range radius, image/child content, default radius, nested args, strings/comments.
  assert.deepStrictEqual(lines([
    "CircleAvatar(radius: 20, backgroundColor: Colors.green),",
    "CircleAvatar(radius: 1.4, backgroundColor: Colors.green),",
    "CircleAvatar(radius: 6.1, backgroundColor: Colors.green),",
    "CircleAvatar(radius: 5, backgroundImage: NetworkImage(url)),",
    "CircleAvatar(radius: 5, foregroundImage: AssetImage('badge.png')),",
    "CircleAvatar(radius: 5, child: Text('A')),",
    "CircleAvatar(backgroundColor: Colors.green),",
    "CircleAvatar(minRadius: 4, maxRadius: 4, backgroundColor: Colors.green),",
    "CircleAvatar(backgroundColor: colorFor(radius: 4)),",
    "CircleAvatar(radius: 4 + 16, backgroundColor: Colors.green),",
    'final example = "CircleAvatar(radius: 4, backgroundColor: Colors.green)";',
    "// CircleAvatar(radius: 4, backgroundColor: Colors.green)",
  ].join("\n")), []);
});

test("status-dot flags small Flutter Icon(Icons.circle) and Icon(Icons.fiber_manual_record) dots (issue #1155)", () => {
  const lines = (src) => scanSource(src, "status.dart", { kind: "mobile" }).filter((f) => f.rule === "status-dot").map((f) => f.line);

  // Exact issue repro, both glyphs, const, multiline, and arbitrary named-argument order.
  assert.deepStrictEqual(lines([
    'Row(children: [Icon(Icons.circle, size: 8, color: Colors.green), Text("Online")]),',
    'Row(children: [Icon(Icons.fiber_manual_record, color: Colors.green, size: 10), Text("Online")]),',
    "const Icon(size: 3, Icons.circle, color: Colors.red),",
    "Icon(",
    "  color: Colors.green,",
    "  size: 12.0,",
    "  Icons.fiber_manual_record,",
    "),",
  ].join("\n")), [1, 2, 3, 4]);

  // Near misses stay quiet: missing size (24 default), out-of-range size, other glyphs, non-plain expressions, strings/comments.
  assert.deepStrictEqual(lines([
    'Row(children: [Icon(Icons.circle, size: 32), Text("Record")]),',
    'Row(children: [Icon(Icons.home, size: 8), Text("Home")]),',
    "Icon(Icons.circle),",
    "Icon(Icons.fiber_manual_record, color: Colors.green),",
    "Icon(Icons.circle, size: 2.9),",
    "Icon(Icons.circle, size: 12.1),",
    "Icon(Icons.circle_outlined, size: 8),",
    "Icon(Icons.circle, size: 4 + 4),",
    "IconButton(icon: Icon(Icons.home, size: 8), onPressed: () {}),",
    'final example = "Icon(Icons.circle, size: 8)";',
    "// Icon(Icons.circle, size: 8)",
  ].join("\n")), []);
});

test("default-lucide flags three stock feature icons once, on the import line", () => {
  const rulesFor = (src, file = "Features.tsx") => scanSource(src, file).filter((f) => f.rule === "default-lucide");
  const icons = (attrs = "") => [
    "export const Features = () => (",
    "  <>",
    `    <Zap className="h-6 w-6 text-primary"${attrs} />`,
    `    <Rocket className="h-6 w-6 text-primary"${attrs} />`,
    `    <Shield className="h-6 w-6 text-primary"${attrs} />`,
    "  </>",
    ");",
  ].join("\n");
  const example = 'import { Zap, Rocket, Shield, ArrowRight } from "lucide-react";\n\n' + icons() + "\n";
  assert.deepStrictEqual(rulesFor(example).map((f) => f.line), [1]);

  // A house stroke on the icons is a choice, not the default.
  const stroked = 'import { Zap, Rocket, Shield, ArrowRight } from "lucide-react";\n\n' + icons(" strokeWidth={1.5}") + "\n";
  assert.deepStrictEqual(rulesFor(stroked), []);
  const absolute = 'import { Zap, Rocket, Shield } from "lucide-react";\n\n' + icons(" absoluteStrokeWidth") + "\n";
  assert.deepStrictEqual(rulesFor(absolute), []);

  // A stroke on the file's own hand-drawn SVG does not touch the Lucide icons.
  const custom = [
    'import { Zap, Rocket, Shield } from "lucide-react";',
    "",
    icons(),
    "export const Logo = () => (",
    '  <svg viewBox="0 0 24 24" strokeWidth={1.5} onClick={() => go(a > b)}>',
    '    <path d="M4 12h16" stroke-width="3" />',
    "  </svg>",
    ");",
    "",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(custom).map((f) => f.line), [1]);
  const label = custom.replace("</svg>", '  <text x="2" y="20" strokeWidth={2}>Logo</text>\n  </svg>');
  assert.deepStrictEqual(rulesFor(label).map((f) => f.line), [1]);
  const tspan = custom.replace("</svg>", '  <text><tspan stroke-width="2">L</tspan></text>\n  </svg>');
  assert.deepStrictEqual(rulesFor(tspan).map((f) => f.line), [1]);
  const image = custom.replace("</svg>", '  <image href="logo.png" strokeWidth={2} />\n  </svg>');
  assert.deepStrictEqual(rulesFor(image).map((f) => f.line), [1]);
  // ...but icons nested in an expression on a plain SVG tag keep their stroke.
  const nested = [
    'import { Zap, Rocket, Shield } from "lucide-react";',
    "",
    "export const Badge = () => (",
    '  <g children={<><Zap strokeWidth={1.5} /><Rocket strokeWidth={1.5} /><Shield strokeWidth={1.5} /></>} />',
    ");",
    "",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(nested), []);
  // An apostrophe in nested JSX text is not a quote, so the stroke after it is kept.
  const apostrophe = nested.replace(
    /<g children=\{.*\} \/>/,
    "<g children={ok ? <Zap strokeWidth={1.5} /> : <span>Don't stop</span>} />",
  );
  assert.notStrictEqual(apostrophe, nested);
  assert.deepStrictEqual(rulesFor(apostrophe), []);
  assert.deepStrictEqual(rulesFor(apostrophe.replace(/strokeWidth=\{1\.5\} /, "")).map((f) => f.line), [1]);

  // Interface chrome is what an icon set is for.
  assert.deepStrictEqual(rulesFor('import { ChevronDown, X, Menu, Search } from "lucide-react";\n'), []);

  // Two feature icons are normal; the tell is the grid.
  assert.deepStrictEqual(rulesFor('import { Zap, Rocket, ArrowRight } from "lucide-react";\n'), []);

  // Names count only whole, so lookalikes and Sparkles stay out of the count.
  assert.deepStrictEqual(rulesFor('import { Zap, ShieldOff, Stars, Sparkles, Starburst } from "lucide-react";\n'), []);

  // The ...Icon and Lucide... aliases count, as do renames and other Lucide packages.
  assert.deepStrictEqual(rulesFor('import { ZapIcon, LucideRocket, Target as Aim } from "lucide-react";\n').length, 1);
  assert.deepStrictEqual(rulesFor('import { Zap, Zap as Bolt, ZapIcon } from "lucide-react";\n'), []);
  assert.deepStrictEqual(rulesFor('import { Zap, Rocket, Shield } from "react-feather";\n'), []);
  assert.deepStrictEqual(rulesFor('import { Award, Layers, Cpu } from "@lucide/svelte";\n', "a.svelte").length, 1);
  assert.deepStrictEqual(rulesFor('import { Users, Lock, Globe, Bell, Star, Heart, CheckCircle } from "lucide-react";\n'), []);
});

test("default-lucide reads a CommonJS require of three stock feature icons", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('const { Zap, Rocket, Shield } = require("lucide-react");\n<Zap /><Rocket /><Shield />\n'), ["default-lucide"]);
  // Two icons are not a grid, and another package is not Lucide.
  assert.deepStrictEqual(rulesFor('const { Zap, Rocket } = require("lucide-react");\n<Zap /><Rocket />\n'), []);
  assert.deepStrictEqual(rulesFor('const { Zap, Rocket, Shield } = require("some-icons");\n<Zap /><Rocket /><Shield />\n'), []);
});

test("default-lucide counts Lucide icons named as Iconify strings (issue #653)", () => {
  const lucideLines = (src, file = "Features.vue") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "default-lucide").map((f) => f.line);
  const nuxt = '<script setup>\nconst features = [\n  { icon: "i-lucide-zap", title: "Fast" },\n  { icon: "i-lucide-rocket", title: "Launch" },\n  { icon: "i-lucide-shield-check", title: "Secure" },\n];\n</script>\n';
  assert.deepStrictEqual(lucideLines(nuxt), [3]);
  const iconify = '<template>\n  <Icon name="lucide:zap" />\n  <Icon name="lucide:rocket" />\n  <Icon name="lucide:trending-up" />\n</template>\n';
  assert.deepStrictEqual(lucideLines(iconify), [2]);
  const mixed = 'import { Zap, Rocket } from "lucide-vue-next";\nconst icon = "i-lucide-target";\n';
  assert.deepStrictEqual(lucideLines(mixed, "Features.ts"), [1]);

  const two = '<Icon name="lucide:zap" />\n<Icon name="lucide:rocket" />\n';
  assert.deepStrictEqual(lucideLines(two), []);
  const others = '<Icon name="lucide:zap" />\n<Icon name="i-lucide-zap-off" />\n<Icon name="i-lucide-shield-alert" />\n<Icon name="i-heroicons-bolt" />\n<Icon name="tabler:rocket" />\n';
  assert.deepStrictEqual(lucideLines(others), []);
});

test("default-lucide counts Lucide icons named in data-lucide attributes (issue #833)", () => {
  const lucideLines = (src, file = "index.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "default-lucide").map((f) => f.line);
  const cdn = '<script src="https://unpkg.com/lucide@latest"></script>\n<ul>\n  <li><i data-lucide="zap"></i> Fast</li>\n  <li><i data-lucide="shield-check"></i> Secure</li>\n  <li><i data-lucide="rocket"></i> Ships today</li>\n</ul>\n<script>lucide.createIcons();</script>\n';
  assert.deepStrictEqual(lucideLines(cdn), [3]);
  const stroked = '<i data-lucide="zap" stroke-width="1.5"></i>\n<i data-lucide="rocket"></i>\n<i data-lucide="shield-check"></i>\n';
  assert.deepStrictEqual(lucideLines(stroked), []);
  const globalStroke = '<script>lucide.createIcons({ attrs: { "stroke-width": 1.5 } });</script>\n<i data-lucide="zap"></i>\n<i data-lucide="rocket"></i>\n<i data-lucide="shield-check"></i>\n';
  assert.deepStrictEqual(lucideLines(globalStroke), []);
  const quiet = '<i data-lucide="zap"></i>\n<i data-lucide="rocket"></i>\n<i data-lucide="menu"></i>\n';
  assert.deepStrictEqual(lucideLines(quiet), []);
  const spaced = '<i data-lucide = zap></i>\n<i data-lucide=\'rocket\'></i>\n<i data-lucide = "shield-check"></i>\n';
  assert.deepStrictEqual(lucideLines(spaced), [1]);
  const misleading = '<i title="data-lucide=zap"></i>\n<i x-data-lucide="rocket"></i>\n<i data-lucide="shield"></i>\n<i data-lucide="menu"></i>\n';
  assert.deepStrictEqual(lucideLines(misleading), []);
  const strokedSvg = '<svg data-lucide="zap" stroke-width="2"><path d="M0 0" /></svg>\n<i data-lucide="rocket"></i>\n<i data-lucide="shield-check"></i>\n';
  assert.deepStrictEqual(lucideLines(strokedSvg), []);
  const lessThanInAttribute = '<i title="a<b" data-lucide="zap"></i>\n<i data-lucide="shield-check"></i>\n<i data-lucide="rocket"></i>\n';
  assert.deepStrictEqual(lucideLines(lessThanInAttribute), [1]);
  assert.deepStrictEqual(lucideLines(`</div>${"data-lucide ".repeat(1000)}`), []);
  const unrelatedImport = 'import { Menu } from "lucide-react";\n<i data-lucide="zap"></i>\n<i data-lucide="rocket"></i>\n<i data-lucide="shield-check"></i>\n';
  assert.deepStrictEqual(lucideLines(unrelatedImport), [2]);
});

test("default-lucide counts Lucide SVGs copied with their lucide-<name> class", () => {
  const lines = (src, file = "index.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "default-lucide").map((f) => f.line);
  const svg = (name, width = "2", attr = "class") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" ${attr}="lucide lucide-${name}"><path d="M1 1"/></svg>`;

  assert.deepStrictEqual(lines([svg("zap"), svg("rocket"), svg("shield-check")].join("\n")), [1]);
  assert.deepStrictEqual(lines([svg("zap", "2", "className"), svg("target", "2", "className"), svg("cpu", "2", "className")].join("\n"), "Features.tsx"), [1]);
  assert.deepStrictEqual(lines([
    '<svg onClick={() => ping()} className={"lucide lucide-zap"}><path d="M1 1"/></svg>',
    '<svg onClick={() => ping()} className={`lucide lucide-rocket`}><path d="M1 1"/></svg>',
    '<svg onClick={() => ping()} className="lucide lucide-shield"><path d="M1 1"/></svg>',
  ].join("\n"), "Features.tsx"), [1]);
  // a stroke width of its own is a house style, and other icons are not the stock set
  assert.deepStrictEqual(lines([svg("zap", "1.5"), svg("rocket", "1.5"), svg("shield", "1.5")].join("\n")), []);
  assert.deepStrictEqual(lines([svg("zap"), svg("rocket"), svg("bell")].join("\n")), []);
});

test("default-lucide flags a Vue SFC importing from lucide-vue-next", () => {
  const sfc = [
    "<script setup>",
    'import { Zap, Rocket, Shield } from "lucide-vue-next";',
    "</script>",
    "<template>",
    "  <Zap class=\"h-6 w-6\" />",
    "  <Rocket class=\"h-6 w-6\" />",
    "  <Shield class=\"h-6 w-6\" />",
    "</template>",
    "",
  ].join("\n");
  const found = scanSource(sfc, "Features.vue").filter((f) => f.rule === "default-lucide");
  assert.deepStrictEqual(found.map((f) => f.line), [2]);
  const stroked = sfc.replace(/<(Zap|Rocket|Shield) /g, '<$1 :stroke-width="1.5" ');
  assert.deepStrictEqual(scanSource(stroked, "Features.vue").filter((f) => f.rule === "default-lucide"), []);
});

test("default-lucide blanks every hand-drawn tag in a large icon file and keeps a stroke after an unclosed one", () => {
  const rulesFor = (src) => scanSource(src, "Icons.tsx").filter((f) => f.rule === "default-lucide");
  const head = 'import { Zap, Rocket, Shield } from "lucide-react";\n\n';
  // Thousands of closed tags with their own stroke are all blanked (#613).
  const paths = Array.from({ length: 3000 }, (_, i) => `    <path d="M${i} 0h4" stroke-width="2" />`).join("\n");
  const sprite = head + "export const Sprite = () => (\n  <svg strokeWidth={1.5}>\n" + paths + "\n  </svg>\n);\n";
  assert.deepStrictEqual(rulesFor(sprite).map((f) => f.line), [1]);
  // A later tag nested in an earlier tag's expression still keeps the icons' stroke.
  const nested = head + "export const A = () => (\n  <svg strokeWidth={2} />\n);\n" +
    "export const B = () => <g children={<><Zap strokeWidth={1.5} /><Rocket /><Shield /></>} />;\n";
  assert.deepStrictEqual(rulesFor(nested), []);
  // A tag that never closes leaves the stroke after it in place.
  assert.deepStrictEqual(rulesFor(head + "const a = b <svg c;\nconst d = { strokeWidth: 2 };\n"), []);
});

test("default-font flags Inter as the only font on a website", () => {
  const linesFor = (src, file) => scanSource(src, file).filter((f) => f.rule === "default-font").map((f) => f.line);
  // The two files from the issue.
  assert.deepStrictEqual(linesFor('import { Inter } from "next/font/google";\nconst inter = Inter({ subsets: ["latin"] });\n', "app/layout.tsx"), [1]);
  assert.deepStrictEqual(linesFor("body { font-family: 'Inter', sans-serif; }\n", "globals.css"), [1]);
  // next/font/google, multi-line and aliased.
  assert.deepStrictEqual(linesFor('import {\n  Inter as Sans,\n} from "next/font/google";\n', "layout.tsx"), [1]);
  // @fontsource packages.
  assert.deepStrictEqual(linesFor('import "@fontsource/inter";\n', "main.ts"), [1]);
  assert.deepStrictEqual(linesFor('import "@fontsource-variable/inter";\n', "main.ts"), [1]);
  assert.deepStrictEqual(linesFor('import "@fontsource/inter/400.css";\n', "main.ts"), [1]);
  // Google Fonts URLs in a <link> and a CSS @import.
  assert.deepStrictEqual(linesFor('<head>\n  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&amp;display=swap" rel="stylesheet">\n</head>\n', "index.html"), [2]);
  assert.deepStrictEqual(linesFor("@import url('https://fonts.googleapis.com/css2?family=Inter&display=swap');\n", "app.css"), [1]);
  assert.deepStrictEqual(linesFor('<link href="https://fonts.googleapis.com/css?family=Inter:400,700" rel="stylesheet">\n', "index.html"), [1]);
  // font-family / fontFamily whose first family is Inter or Inter var.
  assert.deepStrictEqual(linesFor("html { font-family: Inter, system-ui, sans-serif; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor('html { font-family: "Inter var", sans-serif; }\n', "a.scss"), [1]);
  assert.deepStrictEqual(linesFor('const s = { fontFamily: "Inter, sans-serif" };\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor('const s = { "fontFamily": "Inter, sans-serif" };\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor('<Text fontFamily="Inter" />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor('<Text fontFamily={"Inter, sans-serif"} />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor('<Text data-fontFamily="Inter" />\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("const s = { fontFamily: ['Inter var', 'sans-serif'] };\n", "theme.js"), [1]);
  assert.deepStrictEqual(linesFor('<style>\n  body { font-family: "Inter"; }\n</style>\n', "App.vue"), [2]);
  // An inline style ends at its attribute's quote, not in the HTML after it.
  assert.deepStrictEqual(linesFor('<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">\n<p style="font-family: Inter">Hello</p>\n', "index.html"), [1]);
  assert.deepStrictEqual(linesFor("<p style='font-family: \"Inter\", sans-serif'>Hello</p>\n", "index.html"), [1]);
  // A --font-family custom property does not load or apply a font.
  assert.deepStrictEqual(linesFor(":root { --font-family: Fraunces; }\nbody { font-family: Inter; }\n", "a.css"), [2]);
  // !important, with or without a space after the !, is not part of the family.
  assert.deepStrictEqual(linesFor("body { font-family: Inter !important; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("body { font-family: Inter ! IMPORTANT; }\n", "a.css"), [1]);
  // Once per file, on the first match.
  assert.deepStrictEqual(linesFor("@import url('https://fonts.googleapis.com/css2?family=Inter');\nbody { font-family: Inter, sans-serif; }\nh1 { font-family: Inter; }\n", "a.css"), [1]);
});

test("default-font reads a Sass variable and a preloaded gstatic file", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("$font-body: Inter, sans-serif;\n", "theme.scss"), ["default-font"]);
  assert.deepStrictEqual(rulesFor('<link rel="preload" href="https://fonts.gstatic.com/s/inter/v13/x.woff2" as="font">\n', "index.html"), ["default-font"]);
  // Another family is not Inter, and a pairing stays quiet.
  assert.deepStrictEqual(rulesFor("$font-body: Inter, sans-serif;\n$font-size-base: 1rem;\n$font-weight-bold: 700;\n$font-heading: $font-body;\n", "theme.scss"), ["default-font"]);
  assert.deepStrictEqual(rulesFor("$font-body: Poppins, sans-serif;\n", "theme.scss"), []);
  assert.deepStrictEqual(rulesFor('<link rel="preload" href="https://fonts.gstatic.com/s/roboto/v30/x.woff2" as="font">\n', "index.html"), []);
  assert.deepStrictEqual(rulesFor("@import url(https://fonts.googleapis.com/css2?family=Inter&family=Roboto);\n", "a.css"), []);
});

test("default-font reads Inter set in Nuxt's font modules and Astro's fonts API", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "default-font").length;
  for(const [src, file] of [
    ["export default defineNuxtConfig({\n  googleFonts: { families: { Inter: true } },\n});\n", "nuxt.config.ts"],
    ['export default defineNuxtConfig({\n  googleFonts: { display: "swap", families: { Inter: { wght: [400, 700] } } },\n});\n', "nuxt.config.ts"],
    ['export default defineNuxtConfig({\n  fonts: { families: [{ name: "Inter", provider: "google" }] },\n});\n', "nuxt.config.ts"],
    ['export default defineConfig({ experimental: { fonts: [{ provider: fontProviders.google(), name: "Inter", cssVariable: "--font-inter" }] } });\n', "astro.config.mjs"],
  ]) {
    assert.strictEqual(rulesFor(src, file), 1, src);
  }

  // A pairing, another family, or a name that is not a font stays quiet
  for(const [src, file] of [
    ['export default defineNuxtConfig({\n  googleFonts: { families: { Inter: true, "Playfair+Display": [700] } },\n});\n', "nuxt.config.ts"],
    ['export default defineNuxtConfig({\n  fonts: { families: [{ name: "Inter", provider: "google" }, { name: "Fraunces", provider: "google" }] },\n});\n', "nuxt.config.ts"],
    ["export default defineNuxtConfig({\n  googleFonts: { families: { Lato: true } },\n});\n", "nuxt.config.ts"],
    ['const user = { name: "Inter", provider: "github" };\n', "session.ts"],
  ]) {
    assert.strictEqual(rulesFor(src, file), 0, src);
  }
});

test("default-font counts a --font-* custom property as a second family (issue #477)", () => {
  const rulesFor = (src, file) => scanSource(src, file).map((f) => f.rule).filter((r) => r === "default-font");
  // A display face in a --font-* variable is a pairing with Inter.
  assert.deepStrictEqual(rulesFor(':root {\n  --font-display: "Fraunces", serif;\n}\nbody { font-family: Inter, sans-serif; }\nh1 { font-family: var(--font-display); }\n', "globals.css"), []);
  // Near misses: Inter alone in a --font-* variable, or only a --font-family variable, still fire.
  assert.deepStrictEqual(rulesFor(':root {\n  --font-sans: "Inter";\n}\nbody { font-family: var(--font-sans); }\n', "globals.css").length, 1);
  assert.deepStrictEqual(rulesFor("body { font-family: Inter, sans-serif; }\n", "only.css").length, 1);
  assert.deepStrictEqual(rulesFor(":root { --font-family: Fraunces; }\nbody { font-family: Inter; }\n", "a.css").length, 1);
  // Size and weight tokens in --font-* are not families, so Inter alone still fires.
  assert.deepStrictEqual(rulesFor(":root { --font-size-base: 16px; --font-weight-bold: 700; --font-line-tight: 1.25; }\nbody { font-family: Inter, sans-serif; }\n", "a.css").length, 1);
});

test("default-font does not read a Tailwind v4 font settings sub-property as a family (issue #1131)", () => {
  const lines = (src) => scanSource(src, "app.css", { kind: "web" }).map((f) => f.rule + ":" + f.line);
  for (const src of [
    '@theme {\n  --font-sans: "Inter", sans-serif;\n  --font-sans--font-feature-settings: "cv11";\n}\n',
    '@theme {\n  --font-sans: "Inter", sans-serif;\n  --font-sans--font-variation-settings: "opsz" 32;\n}\n',
    '@theme {\n  --font-sans: "Inter", sans-serif;\n}\n',
    '@theme {\n  --font-sans: "Inter", sans-serif;\n  --font-sans--font-feature-settings: "cv11", "ss01";\n  --font-sans--font-variation-settings: "opsz" 32;\n}\n',
  ]) assert.deepStrictEqual(lines(src), ["default-font:2"], src);
  // A real second family still pairs with Inter, also next to the settings.
  for (const src of [
    '@theme {\n  --font-sans: "Inter", sans-serif;\n  --font-display: "Fraunces", serif;\n}\n',
    '@theme {\n  --font-sans: "Inter", sans-serif;\n  --font-sans--font-feature-settings: "cv11";\n  --font-display: "Fraunces", serif;\n}\n',
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("default-font reads Inter Display as the same family", () => {
  const rulesFor = (src, file = "a.css") => scanSource(src, file).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('body { font-family: "Inter Display", sans-serif; }\n'), ["default-font"]);
  // A second family is the pairing the rule lets through, and Inter Tight stays a near miss.
  assert.deepStrictEqual(rulesFor('body { font-family: "Inter Display", sans-serif; }\nh1 { font-family: Fraunces, serif; }\n'), []);
  assert.deepStrictEqual(rulesFor('body { font-family: "Inter Tight", sans-serif; }\n'), []);
});

test("default-font counts Inter Variable and InterVariable as Inter (issue #575)", () => {
  const linesFor = (src, file) => scanSource(src, file).filter((f) => f.rule === "default-font").map((f) => f.line);
  // The repro from the issue: one font, reported once on the first Inter.
  assert.deepStrictEqual(linesFor('@import "@fontsource-variable/inter";\nbody { font-family: "Inter Variable", sans-serif; }\n', "global.css"), [1]);
  assert.deepStrictEqual(linesFor(":root { font-family: InterVariable, sans-serif; }\n", "global.css"), [1]);
  // Quoted or not, any letter case, in --font-* and fontFamily.
  assert.deepStrictEqual(linesFor("body { font-family: inter variable, sans-serif; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("body { font-family: 'INTERVARIABLE'; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor(':root {\n  --font-sans: "Inter Variable", sans-serif;\n}\nbody { font-family: var(--font-sans); }\n', "a.css"), [2]);
  assert.deepStrictEqual(linesFor('const s = { fontFamily: "InterVariable, sans-serif" };\n', "a.tsx"), [1]);
  // Near misses: a different family, and a real pairing.
  assert.deepStrictEqual(linesFor('body { font-family: "Inter Tight", sans-serif; }\n', "a.css"), []);
  assert.deepStrictEqual(linesFor('body { font-family: "Inter Variable", sans-serif; }\nh1 { font-family: "Fraunces", serif; }\n', "a.css"), []);
});

test("default-font reads Inter loaded from Bunny Fonts (issue #786)", () => {
  const linesFor = (src, file = "resources/views/layouts/app.blade.php") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "default-font").map((f) => f.line);
  // Only Inter: reported in a <link> and in a CSS @import.
  assert.deepStrictEqual(linesFor('<link href="https://fonts.bunny.net/css?family=inter:400,500,600&display=swap" rel="stylesheet" />\n'), [1]);
  assert.deepStrictEqual(linesFor('<link href="https://fonts.bunny.net/css?family=inter:400,500,600&amp;display=swap" rel="stylesheet" />\n'), [1]);
  assert.deepStrictEqual(linesFor('@import url("https://fonts.bunny.net/css?family=inter:400,600");\n', "resources/css/app.css"), [1]);
  // A second family is a pairing, and a hyphenated name is one family.
  assert.deepStrictEqual(linesFor('<link href="https://fonts.bunny.net/css?family=inter:400|instrument-serif:400" rel="stylesheet" />\n'), []);
  assert.deepStrictEqual(linesFor('<link href="https://fonts.bunny.net/css?family=inter:400%7Cinstrument-serif:400" rel="stylesheet" />\n'), []);
  // No Inter, or a family that only starts with inter.
  assert.deepStrictEqual(linesFor('<link href="https://fonts.bunny.net/css?family=figtree:400,500,600&display=swap" rel="stylesheet" />\n'), []);
  assert.deepStrictEqual(linesFor('<link href="https://fonts.bunny.net/css?family=inter-tight:400" rel="stylesheet" />\n'), []);
});

test("default-font reads Inter loaded from rsms.me (issue #1192)", () => {
  const rules = (s, f) => scanSource(s, f, { kind: "web" }).filter((x) => x.rule === "default-font").map((x) => x.rule + ":" + x.line);
  assert.deepStrictEqual(rules('<link rel="stylesheet" href="https://rsms.me/inter/inter.css">\n', "index.html"), ["default-font:1"]);
  assert.deepStrictEqual(rules('@import url("https://rsms.me/inter/inter.css");\n', "app.css"), ["default-font:1"]);
  assert.deepStrictEqual(rules('const href = "https://rsms.me/inter/inter.css";\n', "fonts.ts"), ["default-font:1"]);
  assert.deepStrictEqual(rules('<link rel="stylesheet" href="https://fonts.bunny.net/css?family=inter:400,600">\n', "index.html"), ["default-font:1"]);
  // A second family loaded in the same file is a pairing.
  assert.deepStrictEqual(rules('<link rel="stylesheet" href="https://rsms.me/inter/inter.css">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces">\n', "index.html"), []);
  // Another path on rsms.me is not the font.
  assert.deepStrictEqual(rules('<a href="https://rsms.me/raster/">Raster</a>\n', "index.html"), []);
});

test("default-font reads the family in a font shorthand (issue #715)", () => {
  const linesFor = (src, file = "global.css") => scanSource(src, file).filter((f) => f.rule === "default-font").map((f) => f.line);
  // The family comes after the size and the optional line-height, quoted or not.
  assert.deepStrictEqual(linesFor('body {\n  font: 400 1rem/1.5 "Inter", system-ui, sans-serif;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: 16px Inter, sans-serif;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: italic 600 1rem/1.4 "Inter Variable", sans-serif;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: 600 120% InterVariable;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: 16px/1.5 Inter;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: 1rem Inter !important;\n}\n'), [2]);
  // An inline style ends at its own closing quote, as font-family does, even with another
  // attribute right behind it.
  assert.deepStrictEqual(linesFor('<p style="font: 16px Inter">x</p>\n'), [1]);
  assert.deepStrictEqual(linesFor('<p style="font: 16px Inter" class="lead">x</p>\n'), [1]);
  // The rest of the shorthand may wrap onto the next line, and a run of spaces inside a
  // family name is the same family.
  assert.deepStrictEqual(linesFor('body {\n  font: 16px Inter,\n    sans-serif;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: 16px Inter   Variable;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: 1rem/1.5 "Fraunces",\n    serif;\n}\nh1 { font-family: Inter; }\n'), []);
  // The line-height may be a function, and a quoted name keeps its own spacing, so
  // "Inter   Variable" is not "Inter Variable".
  assert.deepStrictEqual(linesFor('body {\n  font: 16px/calc(1 + .2) Inter;\n}\n'), [2]);
  assert.deepStrictEqual(linesFor('body {\n  font: 16px "Inter   Variable";\n}\n'), []);
  // A shorthand naming another family is a pairing, as a font-family is.
  assert.deepStrictEqual(linesFor('body {\n  font: 1rem/1.5 "Fraunces", serif;\n}\nh1 { font-family: Inter; }\n'), []);
  // No size, no family: a keyword or a var() names none.
  assert.deepStrictEqual(linesFor('body {\n  font: inherit;\n}\n'), []);
  assert.deepStrictEqual(linesFor('body {\n  font: 1rem/1.5 system-ui;\n}\n'), []);
  assert.deepStrictEqual(linesFor('body {\n  font: var(--font-body);\n}\n'), []);
  assert.deepStrictEqual(linesFor('body { font: var(--body-font, 16px Inter); }\nh1 { font-family: Inter; }\n'), [2]);
  assert.deepStrictEqual(linesFor('body { font: var(--body-font, 16px "Fraunces"); }\nh1 { font-family: Inter; }\n'), [2]);
  // font-size, font-weight and a --font custom property are not the shorthand.
  assert.deepStrictEqual(linesFor('body {\n  font-size: 16px;\n}\n'), []);
  assert.deepStrictEqual(linesFor('body {\n  font-weight: 600;\n}\n'), []);
  assert.deepStrictEqual(linesFor('body {\n  --font: Inter;\n}\n'), []);
});

test("default-font reads the families in a Tailwind v3 fontFamily object (issue #564)", () => {
  const linesFor = (src, file) => scanSource(src, file).filter((f) => f.rule === "default-font").map((f) => f.line);
  // The families sit on line 7 of this config.
  const config = (families) => `const defaultTheme = require("tailwindcss/defaultTheme");\n\nmodule.exports = {\n  theme: {\n    extend: {\n      fontFamily: {\n${families}      },\n    },\n  },\n};\n`;
  // The repro from the issue, the string form, and the Tailwind docs spelling.
  assert.deepStrictEqual(linesFor(config('        sans: ["Inter", ...defaultTheme.fontFamily.sans],\n'), "tailwind.config.js"), [7]);
  assert.deepStrictEqual(linesFor(config('        sans: "Inter, sans-serif",\n'), "tailwind.config.js"), [7]);
  assert.deepStrictEqual(linesFor(config("        sans: ['\"Inter var\"', ...defaultTheme.fontFamily.sans],\n"), "tailwind.config.js"), [7]);
  // The [families, { fontFeatureSettings }] tuple: the settings object is not a family.
  assert.deepStrictEqual(linesFor(config("        sans: [[\"Inter\", \"sans-serif\"], { fontFeatureSettings: '\"cv11\"' }],\n"), "tailwind.config.js"), [7]);
  // A quoted key, as in a config written like JSON.
  assert.deepStrictEqual(linesFor('module.exports = {\n  theme: {\n    "fontFamily": {\n      "sans": ["Inter"],\n    },\n  },\n};\n', "tailwind.config.js"), [4]);
  // A second key with another family is a pairing.
  assert.deepStrictEqual(linesFor(config('        sans: ["Inter", ...defaultTheme.fontFamily.sans],\n        display: ["Fraunces", "serif"],\n'), "tailwind.config.js"), []);
  // Near misses: another sans family, and a mono family with no sans key.
  assert.deepStrictEqual(linesFor(config('        sans: ["Geist", ...defaultTheme.fontFamily.sans],\n'), "tailwind.config.js"), []);
  assert.deepStrictEqual(linesFor(config('        mono: ["JetBrains Mono"],\n'), "tailwind.config.js"), []);
});

test("default-font reads Inter in a Chakra theme's fonts tokens", () => {
  const linesFor = (src, file = "theme.ts") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "default-font").map((f) => f.line);
  // Chakra UI names the families under fonts, the way Tailwind names them under fontFamily.
  const theme = (tokens) => `import { extendTheme } from "@chakra-ui/react";

export const theme = extendTheme({
  fonts: {
${tokens}  },
});
`;
  // Both tokens name Inter, so the page still has one family: one finding, on the first token.
  assert.deepStrictEqual(linesFor(theme("    heading: `'Inter', sans-serif`,\n    body: `'Inter', sans-serif`,\n")), [5]);
  assert.deepStrictEqual(linesFor('export const theme = extendTheme({ fonts: { body: "\'Inter\', sans-serif" } });\n'), [1]);
  // Inter Variable is Inter here too.
  assert.deepStrictEqual(linesFor(theme("    body: `'Inter var', sans-serif`,\n")), [5]);
  // A token with another family is a pairing, and a mono token alone is not the page's font.
  assert.deepStrictEqual(linesFor(theme("    heading: `'Fraunces', serif`,\n    body: `'Inter', sans-serif`,\n")), []);
  assert.deepStrictEqual(linesFor(theme("    mono: `'JetBrains Mono', monospace`,\n")), []);
  // fontSizes and other near keys are not font tokens.
  assert.deepStrictEqual(linesFor("export const theme = { fontSizes: { body: 'Inter' } };\n"), []);
});

test("default-font stays quiet on pairings, lookalikes and native code", () => {
  const rulesFor = (src, file) => scanSource(src, file).map((f) => f.rule).filter((r) => r === "default-font");
  // Inter next to a second family is a real pairing.
  assert.deepStrictEqual(rulesFor('import { Inter, Fraunces } from "next/font/google";\nconst inter = Inter({ subsets: ["latin"] });\n', "layout.tsx"), []);
  assert.deepStrictEqual(rulesFor('import { Inter } from "next/font/google";\nimport localFont from "next/font/local";\n', "layout.tsx"), []);
  assert.deepStrictEqual(rulesFor('import "@fontsource/inter";\nimport "@fontsource/fraunces";\n', "main.ts"), []);
  assert.deepStrictEqual(rulesFor('<link href="https://fonts.googleapis.com/css2?family=Inter&amp;family=Fraunces:wght@600&amp;display=swap" rel="stylesheet">\n', "index.html"), []);
  assert.deepStrictEqual(rulesFor('<link href="https://fonts.googleapis.com/css?family=Inter|Fraunces" rel="stylesheet">\n', "index.html"), []);
  assert.deepStrictEqual(rulesFor("body { font-family: Inter, sans-serif; }\nh1 { font-family: 'Fraunces', serif; }\n", "a.css"), []);
  // Generic and system families are not a second family.
  assert.deepStrictEqual(rulesFor("body { font-family: Inter, sans-serif; }\ncode { font-family: monospace; }\n.x { font-family: inherit; }\n", "a.css").length, 1);
  // Inter Tight is a different family, and Inter later in the stack is not first.
  assert.deepStrictEqual(rulesFor('import { Inter_Tight } from "next/font/google";\n', "layout.tsx"), []);
  assert.deepStrictEqual(rulesFor('import "@fontsource/inter-tight";\n', "main.ts"), []);
  assert.deepStrictEqual(rulesFor("@import url('https://fonts.googleapis.com/css2?family=Inter+Tight');\n", "a.css"), []);
  assert.deepStrictEqual(rulesFor("body { font-family: 'Interstate', sans-serif; }\n", "a.css"), []);
  assert.deepStrictEqual(rulesFor("body {\n  font-family: Inter\n    Tight, sans-serif;\n}\n", "a.css"), []);
  assert.deepStrictEqual(rulesFor("body {\n  font-family:\n    Inter,\n    sans-serif;\n}\n", "a.css").length, 1);
  assert.deepStrictEqual(rulesFor("body { font-family: system-ui, Inter, sans-serif; }\n", "a.css"), []);
  // Commented out.
  assert.deepStrictEqual(rulesFor("/* body { font-family: Inter; } */\n", "a.css"), []);
  // Native stacks are not checked.
  assert.deepStrictEqual(rulesFor("Text('Hi', style: GoogleFonts.inter());\nfinal t = TextStyle(fontFamily: 'Inter');\n", "home.dart"), []);
  assert.deepStrictEqual(rulesFor('Text("Hi").font(.custom("Inter", size: 17))\n', "a.swift"), []);
});

test("default-font does not treat monospace or code fonts as a pairing for Inter (issue #831)", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "web" }).map((f) => f.rule).filter((r) => r === "default-font");
  // next/font/google, @fontsource, Google Fonts URLs, and CSS font-family
  assert.deepStrictEqual(
    rulesFor('import { Inter, JetBrains_Mono } from "next/font/google";\nconst inter = Inter({ subsets: ["latin"] });\nconst mono = JetBrains_Mono({ subsets: ["latin"] });\n', "layout.tsx"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('import "@fontsource/inter";\nimport "@fontsource/fira-code";\n', "main.ts"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('import "@fontsource-variable/inter";\nimport "@fontsource-variable/geist-mono";\n', "main.ts"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('<link href="https://fonts.googleapis.com/css2?family=Inter&amp;family=IBM+Plex+Mono:wght@400&amp;family=Source+Code+Pro&amp;display=swap" rel="stylesheet">\n', "index.html"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: Inter, sans-serif; }\ncode { font-family: "Fira Code", monospace; }\npre { font-family: "Roboto Mono", monospace; }\n', "globals.css"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: Inter, sans-serif; }\ncode { font-family: "Fira Code, Regular", monospace; }\n', "globals.css"),
    ["default-font"],
  );
  // Real display/body pairings, including names merely containing mono/code as substrings, stay quiet.
  assert.deepStrictEqual(
    rulesFor('body { font-family: Inter, sans-serif; }\nh1 { font-family: "Fraunces", serif; }\n', "globals.css"),
    [],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: Inter, sans-serif; }\nh1 { font-family: "Monoton", cursive; }\n', "globals.css"),
    [],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: Inter, sans-serif; }\nh1 { font-family: "Encode Sans", sans-serif; }\n', "globals.css"),
    [],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: Inter, sans-serif; }\nh1 { font-family: "Écode Sans", sans-serif; }\n', "globals.css"),
    [],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: Inter, sans-serif; }\nh1 { font-family: "E\u0301code Sans", sans-serif; }\n', "globals.css"),
    [],
  );
});

test("default-font does not treat icon fonts as a pairing for Inter (issue #1077)", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "web" }).map((f) => f.rule).filter((r) => r === "default-font");
  // Google Fonts link and CSS font-family icon faces.
  assert.deepStrictEqual(
    rulesFor('<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Material+Symbols+Outlined" rel="stylesheet">\n<style>body { font-family: Inter, sans-serif; }</style>\n', "index.html"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: "Inter", sans-serif; }\n.icon { font-family: "Material Icons"; }\n', "styles.css"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: "Inter", sans-serif; }\n.icon { font-family: "Material Icons Two Tone"; }\n', "styles.css"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: "Inter", sans-serif; }\n.icon { font-family: "Material Symbols Rounded"; }\n', "styles.css"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: "Inter", sans-serif; }\n.icon { font-family: "Material Icons Outlined"; }\n', "styles.css"),
    ["default-font"],
  );
  assert.deepStrictEqual(
    rulesFor('body { font-family: "Inter", sans-serif; }\n.fa { font-family: "Font Awesome 6 Free"; }\n', "styles.css"),
    ["default-font"],
  );
  // Real text faces still pair with Inter.
  assert.deepStrictEqual(
    rulesFor('body { font-family: "Inter", sans-serif; }\nh1 { font-family: "Fraunces", serif; }\n', "styles.css"),
    [],
  );
  assert.deepStrictEqual(
    rulesFor('<link href="https://fonts.googleapis.com/css2?family=Inter&family=Instrument+Serif" rel="stylesheet">\n', "index.html"),
    [],
  );
});

test("entrance-everywhere flags the same entrance on three or more blocks", () => {
  const entrances = (src, file) => scanSource(src, file).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  // The example from the issue: flagged once, on the first entrance.
  const landing = [
    'import { motion } from "framer-motion";',
    "",
    "export const Landing = () => (",
    "  <>",
    "    <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>a</motion.section>",
    "    <motion.section initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>b</motion.section>",
    "    <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }}>c</motion.div>",
    "  </>",
    ");",
  ].join("\n");
  assert.deepStrictEqual(entrances(landing, "Landing.tsx"), [5]);

  // m.* elements and an x offset count too.
  const lazy = [
    "<m.div initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }}>a</m.div>",
    "<m.div initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }}>b</m.div>",
    "<m.div initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }}>c</m.div>",
  ].join("\n");
  assert.deepStrictEqual(entrances(lazy, "a.tsx"), [1]);

  // AOS fade-up on three blocks.
  const aos = [
    '<section data-aos="fade-up">a</section>',
    '<section data-aos="fade-up">b</section>',
    '<section data-aos="fade-up">c</section>',
  ].join("\n");
  assert.deepStrictEqual(entrances(aos, "index.html"), [1]);

  // Many data-aos inside a title value are read once and do not hide the
  // real ones after it (#610).
  const aosInTitle = '<p title="' + " data-aos=fade-up".repeat(5000) + '">x</p>\n' + aos;
  assert.deepStrictEqual(entrances(aosInTitle, "index.html"), [2]);

  // tailwindcss-animate / tw-animate-css entrance classes.
  const tw = [
    '<section className="animate-in fade-in slide-in-from-bottom-4 duration-500">a</section>',
    '<section className="animate-in fade-in slide-in-from-bottom-4 duration-500">b</section>',
    '<section className="animate-in fade-in slide-in-from-bottom-4 duration-500">c</section>',
  ].join("\n");
  assert.deepStrictEqual(entrances(tw, "a.tsx"), [1]);

  // Two entrances are a choice, not a habit.
  assert.deepStrictEqual(entrances(landing.split("\n").slice(0, 6).join("\n"), "Landing.tsx"), []);
  assert.deepStrictEqual(entrances(aos.split("\n").slice(0, 2).join("\n"), "index.html"), []);

  // shadcn dialog parts animate on data-[state=open], when they really appear.
  const dialog = [
    '<DialogPrimitive.Overlay className="fixed inset-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />',
    '<DialogPrimitive.Content className="data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-left-1/2" />',
    '<SheetPrimitive.Content className="data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom" />',
  ].join("\n");
  assert.deepStrictEqual(entrances(dialog, "dialog.tsx"), []);

  // AnimatePresence children, initial={false}, and fades that do not start hidden stay quiet.
  const quiet = [
    "<AnimatePresence>",
    "  {open && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>menu</motion.div>}",
    "  {toast && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>toast</motion.div>}",
    "</AnimatePresence>",
    "<motion.div initial={false} animate={{ opacity: 1, y: 0 }}>a</motion.div>",
    "<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>b</motion.div>",
    "<motion.div initial={{ opacity: 0.5, y: 20 }} animate={{ opacity: 1, y: 0 }}>d</motion.div>",
  ].join("\n");
  assert.deepStrictEqual(entrances(quiet, "a.tsx"), []);

  // Opacity-only fades written with a zero offset, with or without spaces.
  const zero = [
    "<motion.div initial={{ opacity: 0, y: 0 }} animate={{ opacity: 1 }}>a</motion.div>",
    "<motion.div initial={{ opacity: 0, x: 0, y: 0 }} animate={{ opacity: 1 }}>b</motion.div>",
    '<motion.div initial={{ opacity:0, y: "0px" }} animate={{ opacity: 1 }}>c</motion.div>',
  ].join("\n");
  assert.deepStrictEqual(entrances(zero, "a.tsx"), []);

  // Apostrophes in text and other strings on the line do not hide the class string.
  const prose = [
    "<section title='a' className=\"animate-in fade-in slide-in-from-bottom-4\"><p>We're here</p></section>",
    "<section className=\"animate-in fade-in slide-in-from-bottom-4\"><p>It's fast</p></section>",
    "<p>Don't wait</p><section className=\"animate-in fade-in slide-in-from-bottom-4\">c</section>",
  ].join("\n");
  assert.deepStrictEqual(entrances(prose, "a.tsx"), [1]);
  // Classes split over separate strings are not one entrance.
  const split = Array(3).fill('<section className={cn("animate-in", "fade-in", "slide-in-from-top")}>a</section>').join("\n");
  assert.deepStrictEqual(entrances(split, "a.tsx"), []);

  // Nested AnimatePresence: everything inside the outer scope stays quiet,
  // and the exclusion covers AOS and Tailwind entrances too.
  const nested = [
    "<AnimatePresence>",
    "  <AnimatePresence>{a && <motion.div initial={{ opacity: 0, y: 8 }} />}</AnimatePresence>",
    "  <motion.div initial={{ opacity: 0, y: 8 }}>a</motion.div>",
    "  <motion.div initial={{ opacity: 0, y: 8 }}>b</motion.div>",
    "  <motion.div initial={{ opacity: 0, y: 8 }}>c</motion.div>",
    '  <section data-aos="fade-up">d</section>',
    '  <section className="animate-in fade-in slide-in-from-bottom-4">e</section>',
    "</AnimatePresence>",
  ].join("\n");
  assert.deepStrictEqual(entrances(nested, "a.tsx"), []);
  assert.deepStrictEqual(entrances(`${nested}\n${aos}`, "a.tsx"), [9]);

  // A quoted ">", spaces around "=", and nested fields in initial still count;
  // a nested y does not stand in for the element's own offset.
  const written = [
    '<motion.div title="More > details" initial={{ opacity: 0, y: 20 }}>a</motion.div>',
    "<motion.div initial = {{ opacity: 0, y: 20 }}>b</motion.div>",
    "<motion.div initial={{ opacity: 0, y: 20, transition: { duration: 0.5 } }}>c</motion.div>",
  ].join("\n");
  assert.deepStrictEqual(entrances(written, "a.tsx"), [1]);
  const nestedOnly = Array(3).fill("<motion.div initial={{ opacity: 0, transition: { y: 20 } }}>a</motion.div>").join("\n");
  assert.deepStrictEqual(entrances(nestedOnly, "a.tsx"), []);

  // A class string spread over several lines is one string.
  const multiline = Array(3).fill('<section\n  className="animate-in\n    fade-in\n    slide-in-from-bottom-4"\n>a</section>').join("\n");
  assert.deepStrictEqual(entrances(multiline, "a.tsx"), [1]);

  // One element counts once, however many ways it animates.
  const once = [
    '<section className="animate-in animate-in animate-in fade-in slide-in-from-bottom-4">a</section>',
    '<motion.section data-aos="fade-up" className="animate-in fade-in slide-in-from-left" initial={{ opacity: 0, y: 20 }}>b</motion.section>',
  ].join("\n");
  assert.deepStrictEqual(entrances(once, "a.tsx"), []);
});

test("entrance-everywhere reads Svelte's own transitions (issue #1436)", () => {
  const lines = (src) => scanSource(src, "App.svelte", { kind: "web" }).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  // in: and transition: both run on mount, on every block.
  assert.deepStrictEqual(lines('<section in:fly={{ y: 20 }}>a</section>\n<section in:fly={{ y: 20 }}>b</section>\n<section in:fly={{ y: 20 }}>c</section>\n'), [1]);
  assert.deepStrictEqual(lines('<section transition:fly={{ y: 20 }}>a</section>\n<section transition:fly={{ y: 20 }}>b</section>\n<section transition:slide>c</section>\n'), [1]);
  // Two blocks are a choice, out: runs on the way out, and fade only changes opacity.
  assert.deepStrictEqual(lines('<section in:fly={{ y: 20 }}>a</section>\n<section in:fly={{ y: 20 }}>b</section>\n'), []);
  assert.deepStrictEqual(lines('<section out:fly={{ y: 20 }}>a</section>\n<section out:fly={{ y: 20 }}>b</section>\n<section out:fly={{ y: 20 }}>c</section>\n'), []);
  assert.deepStrictEqual(lines('<section in:fade>a</section>\n<section in:fade>b</section>\n<section in:fade>c</section>\n'), []);
  // A toast or a dialog in an {#if} block really appears, so it does not count.
  assert.deepStrictEqual(lines("{#if saved}<div in:fly={{ y: 20 }}>Saved</div>{/if}\n{#if failed}<div in:fly={{ y: 20 }}>Failed</div>{/if}\n{#if open}<dialog transition:scale>Hi</dialog>{/if}\n"), []);
});

test("entrance-everywhere keys each hit to the tag it sits in, past a < in an attribute", () => {
  const entrances = (src, file) => scanSource(src, file).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  // A comparison inside an attribute expression is not a tag, so the Motion
  // initial and the data-aos on one element still count once: two elements, quiet.
  const compare = [
    '<motion.section hidden={count <limit ? 1 : 0} initial={{ opacity: 0, y: 20 }} data-aos="fade-up">a</motion.section>',
    '<motion.section initial={{ opacity: 0, y: 20 }} hidden={a <b} data-aos="fade-up">b</motion.section>',
  ].join("\n");
  assert.deepStrictEqual(entrances(compare, "a.tsx"), []);
  // A third element reaches the threshold.
  assert.deepStrictEqual(entrances(compare + '\n<section data-aos="fade-up">c</section>', "a.tsx"), [1]);
});

test("entrance-everywhere counts sections passed as JSX in a prop", () => {
  const entrances = (src, file) => scanSource(src, file).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  const panel = [
    "<Panel content={<>",
    "  <motion.section initial={{ opacity: 0, y: 20 }}>a</motion.section>",
    "  <motion.section initial={{ opacity: 0, y: 20 }}>b</motion.section>",
    "  <motion.section initial={{ opacity: 0, y: 20 }}>c</motion.section>",
    "</>} />",
  ].join("\n");
  assert.deepStrictEqual(entrances(panel, "a.tsx"), [2]);
  // Two sections in the prop are still two.
  assert.deepStrictEqual(entrances(panel.split("\n").filter((_, i) => i !== 3).join("\n"), "a.tsx"), []);
  // A comparison in the prop is not a tag: the element keeps both its hits.
  const compare = [
    '<motion.section hidden={a <b && <Icon />} initial={{ opacity: 0, y: 20 }} data-aos="fade-up">a</motion.section>',
    '<motion.section hidden={count <limit ? 1 : 0} initial={{ opacity: 0, y: 20 }} data-aos="fade-up">b</motion.section>',
  ].join("\n");
  assert.deepStrictEqual(entrances(compare, "a.tsx"), []);
});

test("entrance-everywhere reads data-aos as a whole attribute name", () => {
  const entrances = (src, file) => scanSource(src, file).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  const custom = Array(3).fill('<section data-custom-data-aos="fade-up">a</section>').join("\n");
  assert.deepStrictEqual(entrances(custom, "index.html"), []);
  const real = Array(3).fill('<section class="x" data-aos="fade-up">a</section>').join("\n");
  assert.deepStrictEqual(entrances(real, "index.html"), [1]);
  // Unquoted HTML values count; a value that only starts with fade- does not.
  const unquoted = Array(3).fill("<section data-aos=fade-up>a</section>").join("\n");
  assert.deepStrictEqual(entrances(unquoted, "index.html"), [1]);
  const selfClosing = Array(3).fill("<div data-aos=slide-left />").join("\n");
  assert.deepStrictEqual(entrances(selfClosing, "index.html"), [1]);
  const partial = Array(3).fill("<section data-aos=fade-up.x>a</section>").join("\n");
  assert.deepStrictEqual(entrances(partial, "index.html"), []);
  // The same text inside another attribute's value, or in page text, is not an attribute.
  const titled = Array(3).fill(`<section title='data-aos="fade-up"'>a</section>`).join("\n");
  assert.deepStrictEqual(entrances(titled, "index.html"), []);
  const titledJsx = Array(3).fill(`<section title="data-aos=fade-up now">a</section>`).join("\n");
  assert.deepStrictEqual(entrances(titledJsx, "a.tsx"), []);
  const prose = Array(3).fill(`<p>Add data-aos="fade-up" to a section</p>`).join("\n");
  assert.deepStrictEqual(entrances(prose, "index.html"), []);
  const braced = Array(3).fill(`<section data-aos={"fade-up"}>a</section>`).join("\n");
  assert.deepStrictEqual(entrances(braced, "a.tsx"), [1]);
});

test("entrance-everywhere reads Vue's v-motion from @vueuse/motion (issue #587)", () => {
  const entrances = (sections, file = "Home.vue") =>
    scanSource(`<template>\n${sections.map((s) => `  ${s}`).join("\n")}\n</template>\n`, file, { kind: "web" })
      .filter((f) => f.rule === "entrance-everywhere")
      .map((f) => f.line);
  const three = (s) => [s, s, s];

  // v-motion with an initial state that fades and moves in, reported once at the first.
  for (const s of [
    '<section v-motion :initial="{ opacity: 0, y: 40 }" :enter="{ opacity: 1, y: 0 }">a</section>',
    '<section v-motion="fadeUp" :initial="{ opacity: 0, x: -20 }" :enter="{ opacity: 1, x: 0 }">a</section>',
    "<section v-motion v-bind:initial=\"{ opacity: 0, y: '2rem' }\" :enter=\"{ opacity: 1, y: 0 }\">a</section>",
    '<section :initial="{ opacity: 0, y: 40 }" v-motion :enter="{ opacity: 1, y: 0 }">a</section>',
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [2], s);
  }
  // Slide presets.
  for (const s of [
    "<section v-motion-slide-bottom>a</section>",
    "<section v-motion-slide-visible-once-bottom>a</section>",
    '<section class="py-8" v-motion-slide-left>a</section>',
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [2], s);
  }
  // Mixed forms count together.
  assert.deepStrictEqual(
    entrances([
      "<section v-motion-slide-top>a</section>",
      '<section v-motion :initial="{ opacity: 0, y: 40 }">b</section>',
      '<section data-aos="fade-up">c</section>',
    ]),
    [2],
  );

  // Near misses stay quiet.
  for (const s of [
    '<section v-motion :initial="{ opacity: 0 }" :enter="{ opacity: 1 }">a</section>',
    '<section v-motion :initial="{ opacity: 0, y: 0 }">a</section>',
    '<section v-motion :initial="{ opacity: 0, transition: { y: 40 } }">a</section>',
    '<section :initial="{ opacity: 0, y: 40 }">a</section>',
    "<section v-motion-fade>a</section>",
    "<section v-motion-pop>a</section>",
    '<section title="v-motion-slide-bottom">a</section>',
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [], s);
  }
  assert.deepStrictEqual(
    entrances(["<section v-motion-slide-bottom>a</section>", "<section v-motion-slide-bottom>b</section>"]),
    [],
  );
});

test("entrance-everywhere reads a GSAP from() entrance", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  // Three sections that start hidden and moved, one call each.
  assert.deepStrictEqual(rulesFor("gsap.from(a, { opacity: 0, y: 20 });\ngsap.from(b, { opacity: 0, y: 20 });\ngsap.from(c, { opacity: 0, y: 20 });\n"), ["entrance-everywhere"]);
  assert.deepStrictEqual(rulesFor("gsap.fromTo(a, { opacity: 0, y: 24 }, { opacity: 1, y: 0 });\ngsap.fromTo(b, { opacity: 0, y: 24 }, { opacity: 1, y: 0 });\ngsap.fromTo(c, { opacity: 0, y: 24 }, { opacity: 1, y: 0 });\n"), ["entrance-everywhere"]);
  // Two entrances are a choice, not a habit, and an animation that leaves a visible element alone is not one.
  assert.deepStrictEqual(rulesFor("gsap.from(a, { opacity: 0, y: 20 });\ngsap.from(b, { opacity: 0, y: 20 });\n"), []);
  assert.deepStrictEqual(rulesFor("gsap.to(a, { opacity: 0, y: 20 });\ngsap.to(b, { opacity: 0, y: 20 });\ngsap.to(c, { opacity: 0, y: 20 });\n"), []);
  assert.deepStrictEqual(rulesFor("gsap.from(a, { opacity: 0 });\ngsap.from(b, { opacity: 0 });\ngsap.from(c, { opacity: 0 });\n"), []);
});

test("entrance-everywhere reads GSAP's autoAlpha and xPercent/yPercent (issue #1097)", () => {
  const lines = (src) => scanSource(src, "landing.js", { kind: "web" }).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  const three = (call, o) => ["hero", "features", "pricing"].map((c) => `gsap.${call}(".${c}", ${o});\n`).join("");
  assert.deepStrictEqual(lines(three("from", "{ autoAlpha: 0, y: 40 }")), [1]);
  assert.deepStrictEqual(lines(three("from", "{ opacity: 0, yPercent: 20 }")), [1]);
  assert.deepStrictEqual(lines(three("from", "{ autoAlpha: 0, xPercent: -10 }")), [1]);
  assert.deepStrictEqual(lines(three("fromTo", "{ autoAlpha: 0, yPercent: 20 }, { autoAlpha: 1, yPercent: 0 }")), [1]);
  // A fade with no movement, a zero offset, and only two entrances stay quiet.
  assert.deepStrictEqual(lines(three("from", "{ autoAlpha: 0 }")), []);
  assert.deepStrictEqual(lines(three("from", "{ autoAlpha: 0, yPercent: 0 }")), []);
  assert.deepStrictEqual(lines('gsap.from(".hero", { autoAlpha: 0, y: 40 });\ngsap.from(".features", { autoAlpha: 0, y: 40 });\n'), []);
  // Motion's initial={{ ... }} has no autoAlpha, so it is still read only for opacity.
  assert.deepStrictEqual(lines('<motion.div initial={{ autoAlpha: 0, y: 20 }} />\n<motion.div initial={{ autoAlpha: 0, y: 20 }} />\n<motion.div initial={{ autoAlpha: 0, y: 20 }} />\n'), []);
});

test("entrance-everywhere reads Motion for Vue's bound :initial on <motion.*> (issue #629)", () => {
  const entrances = (sections, file = "Landing.vue") =>
    scanSource(`<template>\n${sections.map((s) => `  ${s}`).join("\n")}\n</template>\n`, file, { kind: "web" })
      .filter((f) => f.rule === "entrance-everywhere")
      .map((f) => f.line);
  const three = (s) => [s, s, s];

  // A bound :initial or v-bind:initial that fades and moves in, reported once at the first.
  for (const s of [
    '<motion.section :initial="{ opacity: 0, y: 40 }" :while-in-view="{ opacity: 1, y: 0 }">a</motion.section>',
    '<motion.div :initial="{ opacity: 0, x: -20 }">a</motion.div>',
    "<m.div v-bind:initial=\"{ opacity: 0, y: '2rem' }\">a</m.div>",
    '<motion.section class="py-8" :initial=\'{ opacity: 0, y: 40 }\'>a</motion.section>',
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [2], s);
  }
  // The JSX form keeps working in the same kind of file.
  assert.deepStrictEqual(entrances(three("<motion.div initial={{ opacity: 0, y: 20 }}>a</motion.div>"), "a.tsx"), [2]);

  // An :exit or v-bind:exit makes it a transition between states, like exit= in JSX.
  for (const s of [
    '<motion.section :initial="{ opacity: 0, y: 40 }" :exit="{ opacity: 0 }">a</motion.section>',
    '<motion.section v-bind:exit="{ opacity: 0 }" :initial="{ opacity: 0, y: 40 }">a</motion.section>',
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [], s);
  }
  // Inside AnimatePresence they still do not count.
  const presence = ["<AnimatePresence>", ...three('<motion.div :initial="{ opacity: 0, y: 40 }">a</motion.div>'), "</AnimatePresence>"];
  assert.deepStrictEqual(entrances(presence), []);

  // Near misses stay quiet.
  for (const s of [
    '<motion.section :initial="{ opacity: 0 }">a</motion.section>',
    '<motion.section :initial="{ opacity: 0, y: 0 }">a</motion.section>',
    '<motion.section :initial="{ opacity: 0, transition: { y: 40 } }">a</motion.section>',
    '<motion.section :initial="hidden">a</motion.section>',
    '<motion.section initial="{ opacity: 0, y: 40 }">a</motion.section>',
    `<motion.section title='x :initial="{ opacity: 0, y: 40 }"'>a</motion.section>`,
    `<motion.section title=':initial="{ opacity: 0, y: 40 }"'>a</motion.section>`,
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [], s);
  }
  // Mixed with v-motion, they count together.
  assert.deepStrictEqual(
    entrances([
      '<motion.section :initial="{ opacity: 0, y: 40 }">a</motion.section>',
      '<section v-motion :initial="{ opacity: 0, y: 40 }">b</section>',
      '<section data-aos="fade-up">c</section>',
    ]),
    [2],
  );
  assert.deepStrictEqual(
    entrances(['<motion.section :initial="{ opacity: 0, y: 40 }">a</motion.section>', "<section>b</section>"]),
    [],
  );
});

test("icon-tile catches Jetpack Compose tinted rounded-square icons", () => {
  const boxFlagged = scanSource(
    `@Composable
fun Row() {
    Box(
        modifier = Modifier.size(40.dp).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.1f), RoundedCornerShape(10.dp)),
        contentAlignment = Alignment.Center,
    ) { Icon(Icons.Default.Bolt, contentDescription = null) }
}`,
    "Row.kt",
  ).filter((f) => f.rule === "icon-tile");
  assert.strictEqual(boxFlagged.length, 1);

  const surfaceFlagged = scanSource(
    `@Composable
fun RowSurface() {
    Surface(
        modifier = Modifier.size(40.dp),
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
    ) { Icon(Icons.Default.Bolt, contentDescription = null) }
}`,
    "SurfaceRow.kt",
  ).filter((f) => f.rule === "icon-tile");
  assert.strictEqual(surfaceFlagged.length, 1);

  assert.deepStrictEqual(
    scanSource(
      `Box(modifier = Modifier.size(40.dp).background(Color.Blue, CircleShape)) { Image(...) }
Box(modifier = Modifier.size(40.dp).background(Color.Blue, RoundedCornerShape(10.dp))) { Icon(Icons.Default.Bolt, contentDescription = null) }`,
      "Quiet.kt",
    ).filter((f) => f.rule === "icon-tile"),
    [],
  );
});

test("icon-tile catches SwiftUI tinted rounded-square systemName icons", () => {
  const flagged = scanSource(
    `struct Row: View {
    var body: some View {
        Image(systemName: "bolt.fill")
            .foregroundStyle(.blue)
            .frame(width: 40, height: 40)
            .background(Color.blue.opacity(0.1))
            .clipShape(RoundedRectangle(cornerRadius: 10))
    }
}`,
    "Row.swift",
  ).filter((f) => f.rule === "icon-tile");
  assert.strictEqual(flagged.length, 1);

  assert.deepStrictEqual(
    scanSource(
      `Image(systemName: "bolt.fill")
    .frame(width: 40, height: 40)
    .background(Color.blue)
    .clipShape(RoundedRectangle(cornerRadius: 10))
Image(systemName: "bolt.fill")
    .frame(width: 100, height: 100)
    .background(Color.blue.opacity(0.1))
    .clipShape(RoundedRectangle(cornerRadius: 10))`,
      "Quiet.swift",
    ).filter((f) => f.rule === "icon-tile"),
    [],
  );
});

test("icon-tile catches Compose container colors and stays quiet on CircleShape (issue #570)", () => {
  const hits = (src) =>
    scanSource(src, "Row.kt", { kind: "mobile" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);

  assert.deepStrictEqual(
    hits(`Box(modifier = Modifier.size(40.dp).background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(12.dp))) { Icon(Icons.Default.Bolt, null) }\n`),
    [1],
  );
  assert.deepStrictEqual(
    hits(`Box(modifier = Modifier.size(40.dp).background(MaterialTheme.colorScheme.secondaryContainer, RoundedCornerShape(12.dp))) { Icon(Icons.Default.Bolt, null) }\n`),
    [1],
  );
  assert.deepStrictEqual(
    hits(`Box(modifier = Modifier.size(40.dp).background(MaterialTheme.colorScheme.tertiaryContainer, RoundedCornerShape(12.dp))) { Icon(Icons.Default.Bolt, null) }\n`),
    [1],
  );

  // Near misses: CircleShape instead of RoundedCornerShape
  assert.deepStrictEqual(
    hits(`Box(modifier = Modifier.size(40.dp).background(MaterialTheme.colorScheme.primaryContainer, CircleShape)) { Icon(Icons.Default.Bolt, null) }\n`),
    [],
  );
});

test("icon-tile catches a Compose tile shaped with MaterialTheme.shapes (issue #1084)", () => {
  const hits = (src) =>
    scanSource(src, "FeatureRow.kt", { kind: "mobile" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);
  const tile = (bg) => `Box(\n    modifier = Modifier\n        .size(40.dp)\n        .background(MaterialTheme.colorScheme.primaryContainer, ${bg}),\n    contentAlignment = Alignment.Center,\n) {\n    Icon(Icons.Default.Bolt, contentDescription = null)\n}\n`;
  for (const shape of ["MaterialTheme.shapes.extraSmall", "MaterialTheme.shapes.small", "MaterialTheme.shapes.medium", "MaterialTheme.shapes.large", "RoundedCornerShape(12.dp)"]) {
    assert.deepStrictEqual(hits(tile(shape)), [1], shape);
  }
  assert.deepStrictEqual(
    hits("Surface(\n    shape = MaterialTheme.shapes.small,\n    color = MaterialTheme.colorScheme.secondaryContainer,\n    modifier = Modifier.size(40.dp),\n) {\n    Icon(Icons.Default.Bolt, contentDescription = null)\n}\n"),
    [1],
  );
  // CircleShape and extraLarge (28dp, a circle on a 40dp tile) stay quiet, and so does a theme shape without a tinted container.
  assert.deepStrictEqual(hits(tile("CircleShape")), []);
  assert.deepStrictEqual(hits(tile("MaterialTheme.shapes.extraLarge")), []);
  assert.deepStrictEqual(hits("Box(\n    modifier = Modifier.size(40.dp).background(Color.White, MaterialTheme.shapes.medium),\n) {\n    Icon(Icons.Default.Bolt, contentDescription = null)\n}\n"), []);
});

test("icon-tile catches SwiftUI .tertiary/.quaternary, in: shapes, and .cornerRadius (issue #570)", () => {
  const hits = (src) =>
    scanSource(src, "Row.swift", { kind: "mobile" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);

  assert.deepStrictEqual(
    hits(`Image(systemName: "bolt.fill")
    .frame(width: 40, height: 40)
    .background(.tertiary, in: RoundedRectangle(cornerRadius: 10))
`),
    [1],
  );
  assert.deepStrictEqual(
    hits(`Image(systemName: "bolt.fill")
    .frame(width: 40, height: 40)
    .background(.quaternary, in: .rect(cornerRadius: 10))
`),
    [1],
  );
  assert.deepStrictEqual(
    hits(`Image(systemName: "bolt.fill")
    .frame(width: 40, height: 40)
    .background(Color.blue.opacity(0.15))
    .cornerRadius(10)
`),
    [1],
  );

  // Near misses: Circle shapes and .primary background
  assert.deepStrictEqual(
    hits(`Image(systemName: "bolt.fill")
    .frame(width: 40, height: 40)
    .background(.tertiary, in: Circle())
Image(systemName: "bolt.fill")
    .frame(width: 40, height: 40)
    .background(Color.blue.opacity(0.15))
    .clipShape(Circle())
Image(systemName: "bolt.fill")
    .frame(width: 40, height: 40)
    .background(.primary, in: RoundedRectangle(cornerRadius: 10))
`),
    [],
  );
});

test("the detector reads .mts, .cts, .cjs, .htm, .pcss and .postcss files (issue #416)", () => {
  const jsx = 'export const A = () => <div className="bg-gradient-to-r from-purple-500 to-pink-500" />;\n';
  const html = '<div class="bg-gradient-to-r from-purple-500 to-pink-500">x</div>\n';
  const css = ".hero { background: linear-gradient(90deg, #7c3aed, #db2777); }\n";
  const cases = [
    ["comp.mts", jsx],
    ["comp.cts", jsx],
    ["comp.cjs", jsx],
    ["page.htm", html],
    ["s.pcss", css],
    ["s.postcss", css],
  ];
  for (const [file, src] of cases) {
    assert.deepStrictEqual(scanSource(src, file).map((f) => f.rule), ["slop-gradient"], file);
  }

  // A directory scan picks the files up and counts them.
  const os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-416-"));
  try {
    for (const [file, src] of cases) fs.writeFileSync(path.join(dir, file), src);
    // Declaration and minified files in the new module flavours stay skipped.
    for (const file of ["types.d.mts", "types.d.cts", "vendor.min.cjs", "vendor.min.mjs"]) {
      fs.writeFileSync(path.join(dir, file), jsx);
    }
    // An empty config here keeps a config in the working directory out of the scan.
    fs.mkdirSync(path.join(dir, ".unslop-anything"));
    fs.writeFileSync(path.join(dir, ".unslop-anything", "config.json"), "{}");
    const { findings, filesScanned } = scan([dir]);
    assert.strictEqual(filesScanned, cases.length);
    assert.deepStrictEqual(findings.map((f) => path.basename(f.file)).sort(), cases.map(([file]) => file).sort());
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("declaration and minified files stay skipped whatever the extension case (issue #416)", () => {
  // The extension lookup lowercases the name, so the skip has to as well.
  const jsx = 'export const A = () => <div className="bg-gradient-to-r from-purple-500 to-pink-500" />;\n';
  const os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-416-case-"));
  try {
    for (const file of ["vendor.MIN.JS", "lib.Min.Mjs", "types.D.TS", "types.d.MTS"]) {
      fs.writeFileSync(path.join(dir, file), jsx);
    }
    // Quiet case next to it: an ordinary uppercase-extension file is still read.
    fs.writeFileSync(path.join(dir, "Comp.JS"), jsx);
    fs.mkdirSync(path.join(dir, ".unslop-anything"));
    fs.writeFileSync(path.join(dir, ".unslop-anything", "config.json"), "{}");
    const { findings, filesScanned } = scan([dir]);
    assert.strictEqual(filesScanned, 1);
    assert.deepStrictEqual(findings.map((f) => path.basename(f.file)), ["Comp.JS"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("text output starts each finding with path:line so terminals link it (issue #419)", () => {
  const log = console.log;
  let out = "";
  console.log = (s) => (out += s + "\n");
  try {
    assert.strictEqual(main([path.join(fixtures, "slop")]), 2);
  } finally {
    console.log = log;
  }
  const lines = out.split("\n");
  const file = path.relative(process.cwd(), path.join(fixtures, "slop", "HomeScreen.tsx"));
  const rows = lines.filter((l) => l.startsWith(`${file}:`) && /^\d+ /.test(l.slice(file.length + 1)));
  assert.ok(rows.length > 0, out);
  // The row still carries severity, rule and message after the location.
  assert.match(rows[0], /:\d+ +(critical|noticeable|minor) +[a-z-]+ +\S/);
  // No bare file-name header lines are left: every non-empty line between the
  // summary and the footer is a finding.
  const body = lines.slice(1, lines.findIndex((l) => l.startsWith("Fixes: ")));
  assert.ok(body.filter(Boolean).every((l) => /^.+:\d+ +(critical|noticeable|minor) /.test(l)), out);
});

test("text output keeps files whose names differ only in Unicode form apart (issue #419)", () => {
  const os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-419-"));
  const nfc = "caf\u00e9.html"; // é as one code point
  const nfd = "cafe\u0301.html"; // e + combining acute
  const hit = '<div class="bg-gradient-to-r from-purple-500 to-pink-500">x</div>';
  try {
    fs.writeFileSync(path.join(dir, nfc), [hit, "", hit, ""].join("\n"));
    fs.writeFileSync(path.join(dir, nfd), ["", hit, "", hit].join("\n"));
    fs.mkdirSync(path.join(dir, ".unslop-anything"));
    fs.writeFileSync(path.join(dir, ".unslop-anything", "config.json"), "{}");
    const names = fs.readdirSync(dir);
    if (!names.includes(nfc) || !names.includes(nfd)) return; // file system merged the two names
    const log = console.log;
    let out = "";
    console.log = (s) => (out += s + "\n");
    try {
      main([dir]);
    } finally {
      console.log = log;
    }
    // Each file's rows form one block: the file name changes exactly once.
    const files = out.split("\n").filter((l) => /:\d+ +(critical|noticeable|minor) /.test(l)).map((l) => path.basename(l.replace(/:\d+ .*$/, "")));
    assert.strictEqual(files.length, 4, out);
    assert.strictEqual(files.filter((f, i) => i > 0 && f !== files[i - 1]).length, 1, out);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ignorePaths reads *, ? and ** inside whole path segments (issue #418)", () => {
  const os = require("os");
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "unslop-418-")));
  const slop = 'const a = "Oops";\n';
  const files = ["src/legacy/Old.ts", "src/legacy/deep/Deeper.ts", "src/Hero.generated.ts", "src/v1/A.ts", "src/v10/B.ts", "src/ui/Button.ts", "src/guide/G.ts", "Keep.ts"];
  try {
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), slop);
    }
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    fs.writeFileSync(path.join(root, ".unslop-anything", "config.json"), JSON.stringify({ ignorePaths: ["src/legacy/**", "*.generated.ts", "src/v?/**", "ui"] }));
    const found = scan([root]).findings.map((f) => path.basename(f.file)).sort();
    assert.deepStrictEqual(found, ["B.ts", "G.ts", "Keep.ts"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("unvirtualized-list catches List.generate in a Flutter scroll view (issue #470)", () => {
  const lines = (src) => scanSource(src, "list.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  assert.deepStrictEqual(lines("SingleChildScrollView(child: Column(children: List.generate(items.length, (i) => ItemRow(items[i]))))"), [1]);
  assert.deepStrictEqual(lines("ListView(children: List.generate(items.length, (i) => ItemRow(items[i])))"), [1]);
  assert.deepStrictEqual(lines("ListView(children: [Header(), ...List.generate(items.length, (i) => ItemRow(items[i]))])"), [1]);

  // A horizontal scroller stays quiet, like the .map( form.
  assert.deepStrictEqual(lines("SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: List.generate(chips.length, (i) => Chip(chips[i]))))"), []);
  assert.deepStrictEqual(lines("ListView(scrollDirection: Axis.horizontal, children: List.generate(chips.length, (i) => Chip(chips[i])))"), []);
});

test("unvirtualized-list catches a shrinkWrap ListView.builder in a Flutter scroll view (issue #976)", () => {
  const lines = (src) => scanSource(src, "feed.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const builder = "ListView.builder(\n  shrinkWrap: true,\n  physics: const NeverScrollableScrollPhysics(),\n  itemCount: items.length,\n  itemBuilder: (c, i) => ListTile(title: Text(items[i])),\n)";
  assert.deepStrictEqual(lines(`SingleChildScrollView(\n  child: Column(children: [const Text('Feed'), ${builder}]),\n)\n`), [1]);
  assert.deepStrictEqual(lines(`ListView(children: [${builder}])\n`), [1]);

  // Quiet: a horizontal builder, a horizontal outer view, no shrinkWrap, shrinkWrap: false, and no scroll view around it.
  assert.deepStrictEqual(lines(`SingleChildScrollView(\n  child: Column(children: [${builder.replace("shrinkWrap: true", "scrollDirection: Axis.horizontal, shrinkWrap: true")}]),\n)\n`), []);
  assert.deepStrictEqual(lines(`SingleChildScrollView(\n  scrollDirection: Axis.horizontal,\n  child: Row(children: [${builder}]),\n)\n`), []);
  assert.deepStrictEqual(lines(`SingleChildScrollView(\n  child: Column(children: [${builder.replace("shrinkWrap: true", "shrinkWrap: false")}]),\n)\n`), []);
  assert.deepStrictEqual(lines(`SingleChildScrollView(\n  child: Column(children: [${builder.replace("shrinkWrap: true,\n  physics: const NeverScrollableScrollPhysics(),\n", "")}]),\n)\n`), []);
  assert.deepStrictEqual(lines(`Dialog(child: Column(children: [${builder}]))\n`), []);
});

test("unvirtualized-list catches mapped children in a Flutter GridView (issue #758)", () => {
  const lines = (src) => scanSource(src, "shop_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  assert.deepStrictEqual(lines("GridView.count(\n  crossAxisCount: 2,\n  children: products.map((p) => ProductCard(p)).toList(),\n)\n"), [1]);
  assert.deepStrictEqual(lines("GridView.extent(\n  maxCrossAxisExtent: 200,\n  children: [for (final p in products) ProductCard(p)],\n)\n"), [1]);
  assert.deepStrictEqual(lines("GridView(\n  gridDelegate: delegate,\n  children: List.generate(items.length, (i) => ItemTile(items[i])),\n)\n"), [1]);

  // Quiet cases: lazy builders, a fixed literal list, and a horizontal grid.
  assert.deepStrictEqual(lines("GridView.builder(\n  gridDelegate: delegate,\n  itemCount: products.length,\n  itemBuilder: (c, i) => ProductCard(products[i]),\n)\n"), []);
  assert.deepStrictEqual(lines("GridView.custom(\n  gridDelegate: delegate,\n  childrenDelegate: SliverChildListDelegate(products.map((p) => ProductCard(p)).toList()),\n)\n"), []);
  assert.deepStrictEqual(lines("GridView.count(\n  crossAxisCount: 2,\n  children: const [A(), B(), C()],\n)\n"), []);
  assert.deepStrictEqual(lines("GridView.count(\n  scrollDirection: Axis.horizontal,\n  crossAxisCount: 2,\n  children: products.map((p) => ProductCard(p)).toList(),\n)\n"), []);
});

test("unvirtualized-list catches eager Flutter slivers in CustomScrollView (issue #793)", () => {
  const lines = (src) => scanSource(src, "orders_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const scroll = (sliver) => `CustomScrollView(\n  slivers: [SliverAppBar(), ${sliver}],\n)\n`;
  const mapped = "items.map((i) => ItemRow(i)).toList()";
  const box = (widget, children) => `SliverToBoxAdapter(child: ${widget}(children: ${children}))`;

  for (const sliver of [
    box("Column", mapped),
    box("Wrap", "[for (final i in items) ItemRow(i)]"),
    box("Column", "List.generate(items.length, (i) => ItemRow(items[i]))"),
    box("Wrap", "[...items.map((i) => ItemRow(i))]"),
    `SliverList(delegate: SliverChildListDelegate(${mapped}))`,
    `SliverList.list(children: ${mapped})`,
  ]) assert.deepStrictEqual(lines(scroll(sliver)), [1], sliver);

  for (const sliver of [
    "SliverList.builder(itemBuilder: (c, i) => ItemRow(items[i]))",
    "SliverList(delegate: SliverChildBuilderDelegate((c, i) => ItemRow(items[i])))",
    "SliverGrid.builder(gridDelegate: grid, itemBuilder: (c, i) => ItemRow(items[i]))",
    box("Column", "[Header(), Summary()]"),
    box("Column", '[Text(items.map((i) => i.name).join(", "))]'),
  ]) assert.deepStrictEqual(lines(scroll(sliver)), [], sliver);

  assert.deepStrictEqual(lines(`CustomScrollView(scrollDirection: Axis.horizontal, slivers: [${box("Column", mapped)}])`), []);
  assert.deepStrictEqual(lines(box("Column", mapped)), []);
});

test("unvirtualized-list ignores Flutter sliver delegate options outside the child list (issue #793)", () => {
  const lines = (src) => scanSource(src, "orders_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const scroll = (children, offset) => `CustomScrollView(slivers: [SliverList(
    delegate: SliverChildListDelegate(${children}, semanticIndexOffset: ${offset}),
  )])`;

  assert.deepStrictEqual(lines(scroll("[Header(), Summary()]", "sections.map((s) => s.length).fold(0, (a, b) => a + b)")), []);
  assert.deepStrictEqual(lines(scroll("items.map((i) => ItemRow(i)).toList()", "0")), [1]);
});

test("unvirtualized-list finds Flutter sliver delegate children after named options (issue #793)", () => {
  const lines = (src) => scanSource(src, "orders_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const scroll = (args) => `CustomScrollView(slivers: [SliverList(delegate: SliverChildListDelegate(${args}))])`;
  const mapped = "items.map((i) => ItemRow(i)).toList()";
  assert.deepStrictEqual(lines(scroll(`semanticIndexOffset: 0, ${mapped}, addSemanticIndexes: false`)), [1]);
  assert.deepStrictEqual(lines(scroll(`semanticIndexOffset: offsets.map((i) => i.value).first, [Header(), Summary()]`)), []);
  assert.deepStrictEqual(lines(scroll(`${mapped}, semanticIndexOffset: 0`)), [1]);
});

test("unvirtualized-list ignores maps inside fixed Flutter sliver children (issue #793)", () => {
  const lines = (src) => scanSource(src, "orders_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const scroll = (sliver) => `CustomScrollView(slivers: [${sliver}])`;
  const fixed = "Text(items.map((i) => i.name).toList().toString())";
  assert.deepStrictEqual(lines(scroll(`SliverList.list(children: [${fixed}])`)), []);
  assert.deepStrictEqual(lines(scroll(`SliverToBoxAdapter(child: Wrap(children: [${fixed}]))`)), []);
  assert.deepStrictEqual(lines(scroll(`SliverList(delegate: SliverChildListDelegate([${fixed}]))`)), []);
  assert.deepStrictEqual(lines(scroll(`SliverList.list(children: [${fixed}, ...items.map((i) => ItemRow(i))])`)), [1]);
  assert.deepStrictEqual(lines(scroll(`SliverList.list(children: <Widget>[if (show) ${fixed}])`)), []);
  assert.deepStrictEqual(lines(scroll(`SliverList.list(children: <Widget>[if (show) ${fixed} else ...items.map((i) => ItemRow(i))])`)), [1]);
  assert.deepStrictEqual(lines(scroll("SliverList.list(children: [...(items.map((i) => ItemRow(i)).toList())])")), [1]);
  assert.deepStrictEqual(lines(scroll("SliverList.list(children: items.map((i) => ItemRow(i)).toList())")), [1]);
});

test("unvirtualized-list sees parenthesized conditional spreads in Flutter slivers (issue #793)", () => {
  const lines = (src) => scanSource(src, "orders_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const mapped = "items.map((i) => ItemRow(i)).toList()";
  const fixed = "Text(items.map((i) => i.name).toList().toString())";
  for (const sliver of [
    (children) => `SliverToBoxAdapter(child: Column(children: ${children}))`,
    (children) => `SliverList.list(children: ${children})`,
    (children) => `SliverList(delegate: SliverChildListDelegate(${children}))`,
  ]) {
    const scroll = (children) => `CustomScrollView(slivers: [${sliver(children)}])`;
    assert.deepStrictEqual(lines(scroll(`[if (show) ...(${mapped})]`)), [1]);
    assert.deepStrictEqual(lines(scroll(`[if (show) ${fixed} else if (other) ...?(${mapped})]`)), [1]);
    assert.deepStrictEqual(lines(scroll(`[if (show) ${fixed} else ...([${fixed}])]`)), []);
  }
});

test("unvirtualized-list checks the Flutter sliver List.of operand (issue #793)", () => {
  const lines = (src) => scanSource(src, "orders_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const scroll = (children) => `CustomScrollView(slivers: [SliverList.list(children: ${children})])`;
  const mapped = "items.map((i) => ItemRow(i)).toList()";
  const fixed = "Text(items.map((i) => i.name).toList().toString())";
  assert.deepStrictEqual(lines(scroll(`List.of(${mapped})`)), [1]);
  assert.deepStrictEqual(lines(scroll(`List<Widget>.of(${mapped}, growable: false)`)), [1]);
  assert.deepStrictEqual(lines(scroll(`[if (show) ...List.of(${mapped})]`)), [1]);
  assert.deepStrictEqual(lines(scroll(`List.of([${fixed}], growable: false)`)), []);
  assert.deepStrictEqual(lines(scroll(`[Text(List.of(${mapped}).toString())]`)), []);
});

test("unvirtualized-list ignores nested horizontal children in Flutter slivers (issue #793)", () => {
  const lines = (src) => scanSource(src, "orders_page.dart").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const scroll = (children) => `CustomScrollView(slivers: [SliverToBoxAdapter(
    child: Column(children: [${children}]),
  )])`;
  const horizontal = "SizedBox(height: 80, child: ListView(scrollDirection: Axis.horizontal, children: chips.map((c) => Chip(c)).toList()))";

  assert.deepStrictEqual(lines(scroll(horizontal)), []);
  assert.deepStrictEqual(lines(scroll(`${horizontal}, ...items.map((i) => ItemRow(i))`)), [1]);
});

test("unvirtualized-list catches forEachIndexed in a scrolling Column (issue #469)", () => {
  const lines = (src) => scanSource(src, "List.kt").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const column = (loop) => `@Composable\nfun A(items: List<Item>) {\n    Column(modifier = Modifier.verticalScroll(rememberScrollState())) {\n        ${loop}\n    }\n}\n`;
  assert.deepStrictEqual(lines(column("items.forEachIndexed { i, item -> Row(item) }")), [3]);
  assert.deepStrictEqual(lines(column("items.forEach { item -> Row(item) }")), [3]);

  // Near miss: a LazyColumn virtualizes its rows, so the same loop stays quiet.
  const lazy = "@Composable\nfun A(items: List<Item>) {\n    LazyColumn {\n        items.forEachIndexed { i, item -> Row(item) }\n    }\n}\n";
  assert.deepStrictEqual(lines(lazy), []);
});

test("unvirtualized-list leaves a SwiftUI List alone", () => {
  const lines = (src) => scanSource(src, "HomeView.swift", { kind: "mobile" }).filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  // List draws its rows on demand, like LazyVStack, so a ForEach inside one is virtualized.
  assert.deepStrictEqual(lines("ScrollView {\n  List {\n    ForEach(items) { Row($0) }\n  }\n}\n"), []);
  assert.deepStrictEqual(lines("ScrollView {\n  List(items) { item in\n    Row(item)\n  }\n}\n"), []);
  // A VStack still lays every row out.
  assert.deepStrictEqual(lines("ScrollView {\n  VStack {\n    ForEach(items) { Row($0) }\n  }\n}\n"), [1]);
});

test("unvirtualized-list catches Compose fastForEach and fastForEachIndexed in a scrolling Column (issue #1156)", () => {
  const lines = (src) => scanSource(src, "Feed.kt", { kind: "mobile" }).filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const column = (loop) => `Column(Modifier.verticalScroll(rememberScrollState())) {\n    ${loop}\n}\n`;
  assert.deepStrictEqual(lines(column("items.fastForEach { item -> Row(item) }")), [1]);
  assert.deepStrictEqual(lines(column("items.fastForEachIndexed { i, item -> Row(item) }")), [1]);

  // Near misses: non-scrolling Column or callback argument like onClick stay quiet.
  assert.deepStrictEqual(lines("Column {\n    items.fastForEach { item -> Row(item) }\n}\n"), []);
  assert.deepStrictEqual(lines(column('Button(onClick = { items.fastForEach { it.select() } }) { Text("Select all") }')), []);
});

test("unvirtualized-list leaves a loop inside a Compose callback alone (issue #721)", () => {
  const lines = (src) => scanSource(src, "DownloadsScreen.kt").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const column = (body) => `Column(Modifier.verticalScroll(rememberScrollState())) {\n    Text("Downloads")\n${body}}\n`;
  // loops in an argument list draw nothing
  assert.deepStrictEqual(lines(column('    Button(onClick = { downloads.forEach { it.cancel() } }) { Text("Cancel all") }\n')), []);
  assert.deepStrictEqual(lines(column("    TextField(value = q, onValueChange = { q = it; for (d in downloads) d.filter(it) })\n")), []);
  assert.deepStrictEqual(lines(column("    Switch(checked = on, onCheckedChange = { c -> downloads.forEachIndexed { i, d -> d.pause(c) } })\n")), []);
  // a loop in the body or in a child's trailing lambda still builds a row per item
  assert.deepStrictEqual(lines(column("    downloads.forEach { DownloadRow(it) }\n")), [1]);
  assert.deepStrictEqual(lines(column("    Card { downloads.forEach { DownloadRow(it) } }\n")), [1]);
  assert.deepStrictEqual(lines(column("    for (d in downloads) {\n        DownloadRow(d)\n    }\n")), [1]);
  assert.deepStrictEqual(lines(column("    for(d in downloads) DownloadRow(d)\n")), [1]);
  assert.deepStrictEqual(lines(column('    val hint = "search for items"\n    Text(hint)\n')), []);
  assert.deepStrictEqual(lines(column('    val hint = "("\n    downloads.forEach { DownloadRow(it) }\n')), [1]);
});

test("unvirtualized-list leaves a loop inside an effect or remember block alone (issue #845)", () => {
  const lines = (src) => scanSource(src, "CartScreen.kt").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const column = (body) => `Column(Modifier.verticalScroll(rememberScrollState())) {\n    Text("Cart")\n${body}}\n`;
  // effect and state blocks run code and draw nothing
  assert.deepStrictEqual(lines(column("    LaunchedEffect(items) { items.forEach { prefetch(it) } }\n")), []);
  assert.deepStrictEqual(lines(column("    LaunchedEffect(items){ items.forEach { prefetch(it) } }\n")), []);
  assert.deepStrictEqual(lines(column("    DisposableEffect(Unit) {\n        listeners.forEach { it.attach() }\n        onDispose { listeners.forEach { it.detach() } }\n    }\n")), []);
  assert.deepStrictEqual(lines(column("    SideEffect { items.forEach { sum += it.price } }\n")), []);
  assert.deepStrictEqual(lines(column("    val total = remember(items) { var sum = 0; items.forEach { sum += it.price }; sum }\n")), []);
  assert.deepStrictEqual(lines(column("    val total = remember { items.forEach { sum += it.price } }\n")), []);
  assert.deepStrictEqual(lines(column("    val total = remember<List<Int>>(items) { items.forEach { sum += it }; emptyList() }\n")), []);
  // a loop in the body or in a child's trailing lambda still builds a row per item
  assert.deepStrictEqual(lines(column("    LaunchedEffect(items) { prefetch() }\n    items.forEach { CartRow(it) }\n")), [1]);
  assert.deepStrictEqual(lines(column("    Card { items.forEach { CartRow(it) } }\n")), [1]);
  assert.deepStrictEqual(lines(column("    widgets.remember(items) { items.forEach { CartRow(it) } }\n")), [1]);
  assert.deepStrictEqual(lines(column("    SideEffect(1) { items.forEach { CartRow(it) } }\n")), [1]);
});

test("unvirtualized-list catches repeat() in a scrolling Column (issue #748)", () => {
  const lines = (src) => scanSource(src, "OrdersScreen.kt").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const scrolling = (body) => `Column(modifier = Modifier.verticalScroll(rememberScrollState())) {\n${body}}\n`;
  // repeat builds every row up front, like forEach
  assert.deepStrictEqual(lines(scrolling("    repeat(50) { index -> OrderRow(orders[index]) }\n")), [1]);
  assert.deepStrictEqual(lines(scrolling("    repeat(orders.size) { OrderRow(orders[it]) }\n")), [1]);
  assert.deepStrictEqual(lines(scrolling("    Card { repeat (3) { PlaceholderRow() } }\n")), [1]);
  // near misses: no verticalScroll, a Row, a LazyColumn, an argument list, or a name that only contains the word
  assert.deepStrictEqual(lines("Column(modifier = Modifier.padding(16.dp)) {\n    repeat(50) { OrderRow(orders[it]) }\n}\n"), []);
  assert.deepStrictEqual(lines("Row(modifier = Modifier.horizontalScroll(rememberScrollState())) {\n    repeat(5) { Chip(it) }\n}\n"), []);
  assert.deepStrictEqual(lines("LazyColumn {\n    item { repeat(50) { OrderRow(orders[it]) } }\n}\n"), []);
  assert.deepStrictEqual(lines(scrolling("    Button(onClick = { repeat(3) { retry() } }) { Text(\"Retry\") }\n")), []);
  assert.deepStrictEqual(lines(scrolling("    val repeatCount = 3\n    onRepeat(repeatCount)\n    Text(\"-\".repeat(repeatCount))\n    val rule = \"=\".repeat(20)\n")), []);
});

test("unvirtualized-list catches a ForEach directly inside a SwiftUI ScrollView (issue #555)", () => {
  const lines = (src) => scanSource(src, "Feed.swift").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const row = "ForEach(items) { item in\n    Row(item: item)\n  }\n";
  assert.deepStrictEqual(lines(`ScrollView {\n  ${row}}\n`), [1]);
  assert.deepStrictEqual(lines(`ScrollView(showsIndicators: false) {\n  ${row}}\n`), [1]);
  // The VStack form still reports once.
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    ${row}  }\n}\n`), [1]);

  // Near misses: lazy stacks, horizontal scrollers and List virtualize or stay short.
  assert.deepStrictEqual(lines(`ScrollView {\n  LazyVStack {\n    ${row}  }\n}\n`), []);
  assert.deepStrictEqual(lines(`ScrollView(.horizontal) {\n  ${row}}\n`), []);
  assert.deepStrictEqual(lines(`List {\n  ${row}}\n`), []);
});

test("unvirtualized-list catches a ForEach that follows a header inside a SwiftUI ScrollView (issue #1138)", () => {
  const lines = (src) => scanSource(src, "Feed.swift", { kind: "mobile" }).filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const row = "ForEach(items) { item in Row(item: item) }\n";
  for (const src of [
    `ScrollView {\n  Text("Recent")\n  ${row}}\n`,
    `ScrollView {\n  header\n  ${row}}\n`,
    `ScrollView {\n  Text("Recent")\n  Divider()\n  ${row}}\n`,
    `ScrollView {\n  ${row}}\n`,
  ]) assert.deepStrictEqual(lines(src), [1], src);

  // Near misses: a lazy stack after the header, horizontal scrollers, and no ForEach at all.
  for (const src of [
    `ScrollView {\n  Text("Recent")\n  LazyVStack { ${row.trim()} }\n}\n`,
    `ScrollView {\n  Text("Recent")\n  LazyVGrid(columns: cols) { ${row.trim()} }\n}\n`,
    `ScrollView(.horizontal) {\n  Text("Recent")\n  ${row}}\n`,
    `ScrollView(.horizontal, showsIndicators: false) {\n  header\n  ${row}}\n`,
    `ScrollView {\n  Text("Recent")\n  Text("Nothing yet")\n}\n`,
    `List {\n  Text("Recent")\n  ${row}}\n`,
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("unvirtualized-list ignores a ForEach in a nested lazy stack under a SwiftUI VStack (issue #844)", () => {
  const lines = (src) => scanSource(src, "Feed.swift").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const row = "ForEach(items) { item in\n    Row(item: item)\n  }\n";
  // Lazy rows under a title in a plain VStack are built on demand.
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    \`LazyVStack\` {\n      ${row}    }\n  }\n}\n`), []);
  assert.deepStrictEqual(
    lines(`ScrollView {\n  VStack { let \`a"b\` = 1 }\n}\nlet label = "ready"\nList {\n  ${row}}\n`),
    [],
  );
  const stringBackticksAroundIdentifier = [
    "ScrollView {",
    "  VStack {",
    '    let hint = "`";',
    "    let `value` = 1;",
    '    Text("LazyVStack {");',
    '    let tail = "`";',
    "    ForEach(items) { item in Row(item: item) }",
    "  }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(stringBackticksAroundIdentifier), [1]);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    Text("Feed")\n    LazyVStack {\n      ${row}    }\n  }\n}\n`), []);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    Text("Photos")\n    LazyVGrid(columns: columns) {\n      ${row}    }\n  }\n}\n`), []);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    Text("Photos")\n    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 3)) {\n      ${row}    }\n  }\n}\n`), []);
  // A ForEach directly in the VStack, or in a nested plain VStack or Grid, still builds every row.
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    Text("Feed")\n    LazyVStack {\n      Text("x")\n    }\n    ${row}  }\n}\n`), [1]);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    VStack {\n      ${row}    }\n  }\n}\n`), [1]);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    Grid {\n      ${row}    }\n  }\n}\n`), [1]);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    LazyVStack(content: {\n      ${row}    }) { EmptyView() }\n  }\n}\n`), []);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    Text("LazyVStack {")\n    ${row}  }\n}\n`), [1]);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    \`ForEach\`(items) { item in Row(item: item) }\n  }\n}\n`), [1]);
  assert.deepStrictEqual(lines(`ScrollView {\n  VStack {\n    Text("ForEach(items) { item in Row(item: item) }")\n  }\n}\n`), []);
});

test("unvirtualized-list reads every SwiftUI ScrollView head on a line the same way (issue #611)", () => {
  const lines = (src) => scanSource(src, "Feed.swift").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const row = "ForEach(items) { item in\n    Row(item: item)\n  }\n";
  assert.deepStrictEqual(lines(`let a = ScrollView(); ScrollView {\n  ${row}}\n`), [1]);
  assert.deepStrictEqual(lines(`let a = ScrollView(); ScrollView(.horizontal) {\n  ${row}}\n`), []);
  assert.deepStrictEqual(lines(`SwiftUI.ScrollView {\n  ${row}}\n`), [1]);
  assert.deepStrictEqual(lines(`ScrollView(.horizontal, showsIndicators: settings.ScrollView) {\n  ${row}}\n`), []);
  assert.deepStrictEqual(lines(`ScrollView(showsIndicators: settings.ScrollView) {\n  ${row}}\n`), [1]);
});

test("decorative-pulse and reduced-motion leave a role=status or aria-busy skeleton wrapper alone (issue #1095)", () => {
  const rules = (src) => scanSource(src, "Card.tsx", { kind: "web" }).map((f) => f.rule);
  // Flowbite: animate-pulse on a wrapper without a background, announced as loading.
  const flowbite = '<div role="status" className="max-w-sm animate-pulse">\n  <div className="h-2.5 w-48 rounded-full bg-gray-200" />\n  <span className="sr-only">Loading...</span>\n</div>\n';
  assert.deepStrictEqual(rules(flowbite), []);
  assert.deepStrictEqual(rules('<div aria-busy="true" className="space-y-3 animate-pulse">\n  <div className="h-4 rounded bg-gray-200" />\n</div>\n'), []);
  assert.deepStrictEqual(rules("<div role='status' aria-live=\"polite\" class='animate-pulse'></div>\n"), []);
  // Only the pulse is a loading state: ping and bounce on a status wrapper still report.
  assert.ok(rules('<div role="status" className="animate-ping" />\n').includes("decorative-pulse"));
  assert.ok(rules('<div aria-busy="true" className="animate-pulse hover:animate-bounce" />\n').includes("decorative-pulse"));
  // No loading role: a pulsing badge still reports, and so do aria-busy="false" and another role.
  for (const src of [
    '<span className="rounded-full bg-indigo-500 px-2 animate-pulse">New</span>\n',
    '<div aria-busy="false" className="animate-pulse" />\n',
    '<div role="alert" className="animate-pulse" />\n',
  ]) {
    const found = rules(src);
    assert.ok(found.includes("decorative-pulse") && found.includes("reduced-motion"), src);
  }
  assert.deepStrictEqual(rules('<motion.div data-role="status" animate={{ scale: [1, 1.05] }} transition={{ repeat: Infinity }} />\n'), ["decorative-pulse"]);
  assert.deepStrictEqual(rules('<motion.div data-aria-busy="true" animate={{ scale: [1, 1.05] }} transition={{ repeat: Infinity }} />\n'), ["decorative-pulse"]);
  // A gray skeleton bar stays quiet, as before.
  assert.deepStrictEqual(rules('<div className="h-4 w-32 rounded bg-gray-200 animate-pulse" />\n'), []);
});

test("decorative-pulse reads daisyUI's base colors and a prefixed neutral palette as a skeleton", () => {
  const pulse = (src, file = "a.tsx") => scanSource(src, file).filter((f) => f.rule === "decorative-pulse").length;
  assert.strictEqual(pulse('<div className="h-4 w-48 animate-pulse rounded bg-base-300" />\n'), 0);
  assert.strictEqual(pulse('<template>\n  <div class="h-5 w-11/12 rounded bg-n-slate-3 animate-pulse" />\n</template>\n', "Card.vue"), 0);
  assert.strictEqual(pulse('<div className={cn("h-4 animate-pulse", "bg-base-200")} />\n'), 0);
  assert.strictEqual(pulse('<span className="animate-pulse rounded-full bg-n-ruby-9" />\n'), 1);
  assert.strictEqual(pulse('<span className="animate-pulse rounded-full bg-base-content" />\n'), 1);
  assert.strictEqual(pulse('<span className="animate-pulse rounded-full bg-database-500" />\n'), 1);
  assert.strictEqual(pulse('<span class="size-1.5 rounded-full {loading ? \'bg-base-300\' : \'animate-pulse bg-red-500\'}"></span>\n', "Rec.svelte"), 1);
});

test("decorative-pulse and reduced-motion read a skeleton's neutral color from another string of its cn() call", () => {
  const rules = (src) => scanSource(src, "a.tsx", { kind: "web" }).map((f) => f.rule).filter((r) => r === "decorative-pulse" || r === "reduced-motion");
  // The same gray bar as one string, split across the strings of one call.
  assert.deepStrictEqual(rules('<div className="h-4 w-32 animate-pulse rounded bg-muted" />\n'), []);
  for (const src of [
    '<div className={cn("h-4 w-32 animate-pulse rounded", "bg-muted")} />\n',
    '<div className={clsx("animate-pulse rounded-md", "bg-gray-200 h-4", className)} />\n',
    '<div className={twMerge("animate-pulse", "rounded-md bg-primary/10")} />\n',
    'const bar = cn(\n  "h-4 animate-pulse rounded",\n  "bg-slate-200",\n);\n',
    // Other quotes inside a plain string, a conditional pulse string, or a non-color bg- utility.
    'const bar = cn("animate-pulse", "bg-muted before:content-[\'\']");\n',
    '<div className={cn("h-4 rounded bg-gray-200", loading && "animate-pulse")} />\n',
    '<div className={cn("h-4 animate-pulse bg-clip-padding", "bg-muted")} />\n',
  ]) {
    assert.deepStrictEqual(rules(src), [], src);
  }
  // A pulse string with a color of its own is that color, whatever the other strings say: the
  // green status dot on a gray base still reports (review on #1752).
  for (const src of [
    '<span className={cn("h-2 w-2 rounded-full bg-gray-300", online && "animate-pulse bg-green-500")} />\n',
    '<span className={cn("rounded-full bg-gray-300", "animate-pulse bg-emerald-500")} />\n',
    '<span className={cn("rounded-full bg-muted", "animate-pulse dark:bg-[#0f0]")} />\n',
  ]) {
    assert.deepStrictEqual(rules(src), ["decorative-pulse", "reduced-motion"], src);
  }
  // A class string nested in an argument styles another element, not the call's.
  assert.deepStrictEqual(
    rules('const c = cn("bg-muted", { badge: <span className="animate-pulse bg-green-500" /> });\n'),
    ["decorative-pulse", "reduced-motion"],
  );
  assert.deepStrictEqual(
    rules('const c = cn("bg-muted", { badge: <span className="animate-pulse rounded" /> });\n'),
    ["decorative-pulse", "reduced-motion"],
  );
  // A neutral color that applies only under a condition, a colored dot, or a gray string in
  // another call says nothing about the pulse: both rules still report.
  for (const src of [
    '<div className={cn("h-4 animate-pulse rounded", active && "bg-muted")} />\n',
    '<div className={cn("h-4 animate-pulse rounded", active ? "bg-muted" : "bg-green-500")} />\n',
    '<span className={cn("animate-pulse rounded-full", "bg-green-500")} />\n',
    '<div className={cn("bg-muted")}>\n  <span className={cn("animate-pulse", "bg-green-500")} />\n</div>\n',
  ]) {
    assert.deepStrictEqual(rules(src), ["decorative-pulse", "reduced-motion"], src);
  }
});

test("decorative-pulse and reduced-motion leave a pulse that only runs while loading alone", () => {
  const rules = (src, file = "a.tsx") => scanSource(src, file, { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rules('<div className={cn("h-4 w-24", isUserLoading && "animate-pulse")} />\n'), []);
  assert.deepStrictEqual(rules('<li className={clsx("rounded", selected && loading && "bg-cal-muted animate-pulse")} />\n'), []);
  assert.deepStrictEqual(rules('<span class="size-3 {loadingChildren ? \'animate-pulse\' : \'\'}" />\n', "Row.svelte"), []);
  assert.deepStrictEqual(rules('<div className={query.isFetching ? "animate-pulse" : ""} />\n'), []);
  // not loading, the other branch, or a flag that only sounds alike still reports
  assert.deepStrictEqual(rules('<span className={cn("size-2", !loading && "animate-pulse bg-green-500")} />\n'), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<span className={loading ? "" : "animate-pulse bg-green-500"} />\n'), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<span className={online && "animate-pulse bg-green-500"} />\n'), ["decorative-pulse", "reduced-motion"]);
  for(const cond of ["! loading &&", "notLoading &&", "loadingDone &&", "hasFinishedLoading &&", "loadingSucceeded &&", "online || loading ?", "online ||\n  loading ?", "online || (ready) && loading ?", "false === loading ?"]) {
    assert.deepStrictEqual(rules(`<span className={${cond} "animate-pulse bg-green-500"} />\n`), ["decorative-pulse", "reduced-motion"], cond);
  }

  // outside a tag too
  assert.deepStrictEqual(rules('const pulse = isLoading && "animate-pulse";\n'), []);
  assert.deepStrictEqual(rules('const pulse = online && loading ? "animate-pulse" : "";\n'), []);
});

test("decorative-pulse and reduced-motion leave shadcn/ui's Skeleton alone (issue #497)", () => {
  const rules = (src, file) => scanSource(src, file, { kind: "web" }).map((f) => f.rule);
  const shadcn = 'function Skeleton({ className, ...props }) {\n  return <div data-slot="skeleton" className={cn("bg-accent animate-pulse rounded-md", className)} {...props} />\n}\n';
  assert.deepStrictEqual(rules(shadcn, "components/ui/skeleton.tsx"), []);
  // Older shadcn pulses on bg-primary/10.
  assert.deepStrictEqual(rules('<div className="animate-pulse rounded-md bg-primary/10" />\n', "a.tsx"), []);
  // The word skeleton in the tag, not the class string: the tag name, data-slot, or the file name.
  assert.deepStrictEqual(rules('<Skeleton className="h-4 w-32 animate-pulse bg-white/10" />\n', "a.tsx"), []);
  assert.deepStrictEqual(rules('<div data-slot="skeleton" className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  assert.deepStrictEqual(rules('<div className="animate-pulse bg-white/10" />\n', "src/Skeleton.tsx"), []);
  // The name may carry more words: SkeletonLoader.vue, DataTableSkeleton.tsx, appearance-skeleton.tsx.
  for(const file of ["components/SkeletonLoader.tsx", "DataTableSkeleton.tsx", "my-account/appearance-skeleton.tsx", "UISkeleton.tsx", "Profile.Skeleton.tsx", "SKELETON.tsx", "src\\Skeleton.tsx", "src\\SkeletonLoader.tsx", "SKELETON-LOADER.tsx", "profile-SKELETON.vue", "DataTableSkeleton.stories.tsx", "card-skeleton.module.tsx"]) {
    assert.deepStrictEqual(rules('<div className="bg-subtle h-4 animate-pulse rounded-md" />\n', file), [], file);
  }

  for(const file of ["skeletons/Badge.tsx", "skeletonize.ts", "no-skeleton-here.tsx", "Exoskeleton.tsx", "Profile.Skeleton.Badge.tsx"]) {
    assert.deepStrictEqual(rules('<div className="bg-subtle h-4 animate-pulse rounded-md" />\n', file), ["decorative-pulse", "reduced-motion"], file);
  }
  // An arrow inside an attribute does not end the tag early.
  assert.deepStrictEqual(rules('<div ref={(el) => track(el)} data-slot="skeleton" className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  // Nor does a comparison in an expression, a ">" in a quoted value, or a "<" comparison inside the tag.
  assert.deepStrictEqual(rules('<Skeleton hidden={count > 0} className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  assert.deepStrictEqual(rules('<Skeleton title="a > b" className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  assert.deepStrictEqual(rules('<Skeleton hidden={a<b} className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  // A comparison is not a tag: n<skeletonCount does not make the pulse a skeleton.
  assert.deepStrictEqual(rules('const classes = n<skeletonCount ? "animate-pulse bg-green-500" : "";\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<Skeleton />\nconst c = n<skeletonCount ? "animate-pulse bg-green-500" : "";\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('const classes = n <skeletonCount ? "animate-pulse bg-green-500" : "";\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('const classes = n < skeletonCount ? "animate-pulse bg-green-500" : "";\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  // Division and >= after the name are arithmetic, not a self-closing tag or a tag end.
  assert.deepStrictEqual(rules('const classes = n <skeletonCount / 2 ? "animate-pulse bg-green-500" : "";\nconst exceeds = n > 0;\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('const ok = n <skeletonCount >= 0;\nconst classes = ok ? "animate-pulse bg-green-500" : "";\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  // A skeleton right after JSX text, or after a nested tag in one of its attributes, is still found.
  assert.deepStrictEqual(rules('<div>Loading<Skeleton className="animate-pulse bg-white/10" /></div>\n', "a.tsx"), []);
  assert.deepStrictEqual(rules('<Skeleton icon={<Icon />} className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  assert.deepStrictEqual(rules('<Skeleton\n  icons={[' + Array(20).fill("<I />").join(", ") + ']}\n  className="animate-pulse bg-white/10"\n/>\n', "a.tsx"), []);
  const longIcons = Array(12).fill('<I title="0123456789012345678901234567890123456789" />').join(", ");
  assert.deepStrictEqual(rules(`<Skeleton icons={[${longIcons}]} className="animate-pulse bg-white/10" />\n`, "a.tsx"), []);
  // A pulse inside a skeleton's children, not its tag, is judged on its own.
  assert.deepStrictEqual(rules('<Skeleton>\n  <span className="animate-pulse bg-green-500" />\n</Skeleton>\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  // A pulsing badge is still decoration, and still has no reduced-motion fallback.
  assert.deepStrictEqual(rules('<span className="animate-pulse bg-green-500 rounded-full" />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  // "skeleton" in another tag, or in a file name that only contains it, does not count.
  assert.deepStrictEqual(rules('<Skeleton />\n<span className="animate-pulse bg-green-500" />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<span className="animate-pulse bg-green-500" />\n', "src/no-skeleton-here.tsx"), ["decorative-pulse", "reduced-motion"]);
  // Only the tag name, data-slot and class or className are evidence; a title is not.
  assert.deepStrictEqual(rules('<div title="skeleton" className="animate-pulse bg-green-500" />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<div className={cn("skeleton", "animate-pulse bg-white/10")} />\n', "a.tsx"), []);
  // In a className expression, only its strings are class names, not the condition around them.
  assert.deepStrictEqual(rules('<div className={n < skeletonCount / 2 ? "animate-pulse bg-green-500" : ""} />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<div className={cn("a", isSkeleton && "b", "animate-pulse bg-green-500")} />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<div className={loading ? "skeleton animate-pulse bg-white/10" : ""} />\n', "a.tsx"), []);
  assert.deepStrictEqual(rules('<div className={page === "skeleton" ? "animate-pulse bg-green-500" : ""} />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<div className={"skeleton" != page ? "animate-pulse bg-green-500" : ""} />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  // A data-slot written as an expression still counts.
  assert.deepStrictEqual(rules('<div data-slot={"skeleton"} className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  // A nested tag's attributes are not the outer tag's.
  assert.deepStrictEqual(rules('<div icon={<Icon data-slot="skeleton" />} className="animate-pulse bg-green-500" />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<div icon={<Icon />} data-slot="skeleton" className="animate-pulse bg-white/10" />\n', "a.tsx"), []);
  // Another animation in the same class string still counts, even on a skeleton.
  assert.deepStrictEqual(rules('<Skeleton className="animate-pulse hover:animate-ping bg-white/10" />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  assert.deepStrictEqual(rules('<div className="animate-pulse animate-bounce bg-gray-200" />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
  // animate-ping on a skeleton is not a loading pulse.
  assert.deepStrictEqual(rules('<Skeleton className="animate-ping" />\n', "a.tsx"), ["decorative-pulse", "reduced-motion"]);
});

test("slop-gradient catches SwiftUI's color .gradient property (issue #559)", () => {
  const lines = (src, file = "Card.swift") => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  assert.deepStrictEqual(lines("RoundedRectangle(cornerRadius: 16)\n  .fill(Color.purple.gradient)\n"), [2]);
  assert.deepStrictEqual(lines('Button("Start") {}\n  .background(.indigo.gradient)\n'), [2]);
  assert.deepStrictEqual(lines("Circle().fill(.pink.gradient)\n"), [1]);
  // Other colors, the accent color and an asset color stay quiet.
  assert.deepStrictEqual(lines("Circle().fill(.blue.gradient)\nCircle().fill(Color.gray.gradient)\n"), []);
  assert.deepStrictEqual(lines('Circle().fill(Color.accentColor.gradient)\nCircle().fill(Color("Brand").gradient)\n'), []);
  // A property that only starts with a slop name is another color.
  assert.deepStrictEqual(lines("Circle().fill(Color.purpleBrand.gradient)\n"), []);
  // Icon, logo and brand files stay quiet, as for the other gradients.
  assert.deepStrictEqual(lines("Circle().fill(Color.purple.gradient)\n", "AppIcon.swift"), []);
  // Only Swift has this property.
  assert.deepStrictEqual(lines("final a = Colors.purple.gradient;\n", "card.dart"), []);
});

test("slop-gradient catches Flutter SweepGradient and SwiftUI EllipticalGradient (issue #467)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  assert.deepStrictEqual(
    lines("final a = BoxDecoration(gradient: SweepGradient(colors: [Colors.purple, Colors.pink]));\n", "sweep.dart"),
    [1],
  );
  assert.deepStrictEqual(
    lines("final a = BoxDecoration(gradient: SweepGradient(colors: [Colors.grey, Colors.black]));\n", "sweep.dart"),
    [],
  );
  assert.deepStrictEqual(
    lines("import SwiftUI\nlet a = EllipticalGradient(colors: [.purple, .pink])\n", "Ell.swift"),
    [2],
  );
  assert.deepStrictEqual(
    lines("import SwiftUI\nlet a = Rectangle().fill(.ellipticalGradient(colors: [.purple, .pink]))\n", "Ell.swift"),
    [2],
  );
  assert.deepStrictEqual(
    lines("import SwiftUI\nlet a = EllipticalGradient(colors: [.gray, .black])\nlet b = Rectangle().fill(.ellipticalGradient(colors: [.gray, .white]))\n", "Ell.swift"),
    [],
  );
  assert.deepStrictEqual(
    lines("// final a = BoxDecoration(gradient: SweepGradient(colors: [Colors.purple, Colors.pink]));\n", "sweep.dart"),
    [],
  );
});

test("slop-gradient catches SwiftUI .angularGradient and .conicGradient shape styles (issue #718)", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "slop-gradient").map((f) => f.line);
  const angular = (stops) => `Circle()\n  .fill(.angularGradient(colors: [${stops}], center: .center, startAngle: .zero, endAngle: .degrees(360)))\n`;
  const conic = (stops) => `Circle()\n  .strokeBorder(.conicGradient(colors: [${stops}], center: .center), lineWidth: 4)\n`;
  assert.deepStrictEqual(lines(angular(".purple, .pink, .purple"), "Ring.swift"), [2]);
  assert.deepStrictEqual(lines(conic(".indigo, .pink"), "Ring.swift"), [2]);
  // Stops outside the palette stay quiet.
  assert.deepStrictEqual(lines(angular(".blue, .teal"), "Ring.swift"), []);
  assert.deepStrictEqual(lines(conic(".orange, .yellow"), "Ring.swift"), []);
  // So does a file named for an icon, logo or brand.
  assert.deepStrictEqual(lines(angular(".purple, .pink"), "AppIcon.swift"), []);
  assert.deepStrictEqual(lines(conic(".indigo, .pink"), "BrandLogo.swift"), []);
});

test("drawer-nav flags Lucide's Menu only when it is imported from Lucide (issue #518)", () => {
  const lines = (src, kind = "mobile", file = "Header.tsx") =>
    scanSource(src, file, { kind }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);
  assert.deepStrictEqual(lines('import { Menu } from "lucide-react-native";\n<Menu size={24} />\n'), [1]);
  assert.deepStrictEqual(lines('import { Home, Menu } from "lucide-react";\n'), [1]);
  assert.deepStrictEqual(lines('import { MenuIcon } from "lucide-react";\n'), [1]);
  assert.deepStrictEqual(lines('import { LucideMenu } from "@lucide/svelte";\n'), [1]);
  assert.deepStrictEqual(lines('import { Menu as Hamburger } from "lucide-vue-next";\n<Hamburger />\n'), [1]);
  assert.deepStrictEqual(lines('import { Menu } from "lucide-react";\n', "universal"), [1]);
  // Once per file, as for the other hamburgers.
  assert.deepStrictEqual(lines('import { Menu } from "lucide-react-native";\n<Menu />\n<Menu />\n'), [1]);
  assert.deepStrictEqual(lines('import { Bars3Icon } from "react-native-heroicons/outline";\n<Bars3Icon size={24} />\n'), [1]);
  // Menu is a plain word and a dropdown component: only Lucide's counts.
  assert.deepStrictEqual(lines('import Menu from "@mui/material/Menu";\n<Menu open={open} />\n'), []);
  assert.deepStrictEqual(lines('import { Menu } from "react-native-paper";\n<Menu visible={visible}>\n'), []);
  assert.deepStrictEqual(lines('import { Home } from "lucide-react-native";\nimport { Menu } from "./Menu";\n<Menu />\n'), []);
  assert.deepStrictEqual(lines("const menu = items;\n<Menu />\n"), []);
  // The rule is mobile and universal only.
  assert.deepStrictEqual(lines('import { Menu } from "lucide-react";\n<Menu />\n', "web"), []);
});

test("drawer-nav reads the Ionicons hamburger imported from ionicons/icons (issue #1086)", () => {
  const lines = (src) => scanSource(src, "Header.tsx", { kind: "mobile" }).filter((f) => f.rule === "drawer-nav").map((f) => f.line);
  const header = (specifiers, icon) => `import { IonIcon } from "@ionic/react";\nimport { ${specifiers} } from "ionicons/icons";\n\nexport const Header = () => <IonIcon icon={${icon}} />;\n`;
  assert.deepStrictEqual(lines(header("menu", "menu")), [2]);
  assert.deepStrictEqual(lines(header("menuOutline", "menuOutline")), [2]);
  assert.deepStrictEqual(lines(header("menuSharp as menuIcon", "menuIcon")), [2]);
  assert.deepStrictEqual(lines(header("homeOutline, menuOutline", "menuOutline")), [2]);
  // Other Ionicons, and a menu from somewhere else, stay quiet.
  assert.deepStrictEqual(lines(header("homeOutline", "homeOutline")), []);
  assert.deepStrictEqual(lines(header("listOutline, menuItem", "listOutline")), []);
  assert.deepStrictEqual(lines('import { menu } from "./data";\nconst a = menu;\n'), []);
});

test("fixed-text-size catches Flutter MediaQuery.withNoTextScaling and withClampedTextScaling at 1.0 (issue #516)", () => {
  const lines = (src) => scanSource(src, "app.dart", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  for (const src of [
    "MediaQuery.withNoTextScaling(child: child);\n",
    "MediaQuery.withClampedTextScaling(maxScaleFactor: 1.0, child: child);\n",
    "MediaQuery.withClampedTextScaling(maxScaleFactor: 1, child: child);\n",
    "MediaQuery.withClampedTextScaling(minScaleFactor: 0.8, child: Text('x'), maxScaleFactor: 1.0);\n",
  ]) assert.deepStrictEqual(lines(src), [1], src);
  for (const src of [
    "MediaQuery.withClampedTextScaling(maxScaleFactor: 1.5, child: child);\n",
    "MediaQuery.withClampedTextScaling(minScaleFactor: 1.0, child: child);\n",
    "// MediaQuery.withNoTextScaling(child: child);\n",
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("fixed-text-size catches Flutter TextScaler.clamp with maxScaleFactor at 1.0 (issue #749)", () => {
  const lines = (src) => scanSource(src, "lib/main.dart", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  for (const src of [
    "MediaQuery(\n  data: MediaQuery.of(context).copyWith(\n    textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.0),\n  ),\n  child: child!,\n)\n",
  ]) assert.deepStrictEqual(lines(src), [3], src);
  for (const src of [
    'Text("Total", textScaler: MediaQuery.textScalerOf(context).clamp(minScaleFactor: 1, maxScaleFactor: 1))\n',
    "final s = scaler?.clamp(maxScaleFactor: 1.0);\n",
  ]) assert.deepStrictEqual(lines(src), [1], src);
  for (const src of [
    "MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3);\n",
    "MediaQuery.textScalerOf(context).clamp(minScaleFactor: 1.0);\n",
    "final x = value.clamp(0, 1);\n",
    'const doc = ".clamp(maxScaleFactor: 1.0)";\n',
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("fixed-text-size catches Flutter textScaleFactor and TextScaler.linear at 1.0 (issue #456)", () => {
  const lines = (src) => scanSource(src, "scale.dart", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  for (const src of [
    "final a = Text('Hi', textScaleFactor: 1.0);\n",
    "final b = Text('Hi', textScaleFactor: 1);\n",
    "final c = MediaQuery.of(context).copyWith(textScaler: const TextScaler.linear(1.0));\n",
    "final f = MediaQuery.of(context).copyWith(textScaler: const TextScaler.linear(1.00));\n",
  ]) assert.deepStrictEqual(lines(src), [1], src);
  for (const src of [
    "final d = Text('Hi', textScaleFactor: 1.5);\n",
    "final e = MediaQuery.of(context).copyWith(textScaler: const TextScaler.linear(1.5));\n",
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("fixed-text-size reads adjustsFontForContentSizeCategory = false", () => {
  const rulesFor = (src) => scanSource(src, "Label.swift", { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("label.adjustsFontForContentSizeCategory = false\nlabel.font = UIFont.systemFont(ofSize: 12)\n"), ["fixed-text-size"]);
  // The opt-in keeps the file exempt, as before.
  assert.deepStrictEqual(rulesFor("label.adjustsFontForContentSizeCategory = true\nlabel.font = UIFont.systemFont(ofSize: 12)\n"), []);
  assert.deepStrictEqual(rulesFor("label.font = UIFont.systemFont(ofSize: 12)\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("badge.font = UIFontMetrics.default.scaledFont(for: .systemFont(ofSize: 11))\nbadge.adjustsFontForContentSizeCategory = false\n"), []);
});

test("fixed-text-size reads text-size-adjust: none in a stylesheet", () => {
  const rulesFor = (src, file = "app.css") => scanSource(src, file, { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("html { -webkit-text-size-adjust: none; }\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("html { text-size-adjust: none; }\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("html { TEXT-SIZE-ADJUST: NONE; }\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("html { text-size-adjust: 100%; }\n"), []);
  assert.deepStrictEqual(rulesFor('<div style={{ WebkitTextSizeAdjust: "none" }} />\n', "App.tsx"), ["fixed-text-size"]);
  assert.deepStrictEqual(scanSource('const opts = { "allowFontScaling": false };\n', "App.tsx", { kind: "mobile" }).map((f) => f.rule), ["fixed-text-size"]);
  assert.deepStrictEqual(scanSource('const opts = { "maxFontSizeMultiplier": 1 };\n', "App.tsx", { kind: "mobile" }).map((f) => f.rule), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor('const Box = styled.div`-webkit-text-size-adjust: none;`;\n', "App.tsx"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor('<div style={{ WebkitTextSizeAdjust: "100%" }} />\n', "App.tsx"), []);
  // the prefixed and the plain declaration in one rule report once, separate rules report each
  assert.deepStrictEqual(rulesFor("html {\n  -webkit-text-size-adjust: none;\n  -moz-text-size-adjust: none;\n  text-size-adjust: none;\n}\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("html { -webkit-text-size-adjust: none; }\nbody { text-size-adjust: none; }\n"), ["fixed-text-size", "fixed-text-size"]);
  assert.deepStrictEqual(scanSource('Text("Hi").font(.system(size: 12))\n', "a.swift", { kind: "mobile" }).map((f) => f.rule), ["fixed-text-size"]);
});

test("fixed-text-size catches SwiftUI .custom(_:fixedSize:) (issue #458)", () => {
  const lines = (src) => scanSource(src, "Fixed.swift", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  assert.deepStrictEqual(lines('import SwiftUI\nlet a = Text("Hi").font(.custom("Inter", fixedSize: 17))\n'), [2]);
  // Near miss: relativeTo: keeps the custom size scaling with Dynamic Type.
  assert.deepStrictEqual(lines('import SwiftUI\nlet b = Text("Hi").font(.custom("Inter", size: 17, relativeTo: .body))\n'), []);
});

test("fixed-text-size catches a .custom font named by a constant (issue #719)", () => {
  const lines = (src) => scanSource(src, "Title.swift", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  // Issue #719 repro: the name is an identifier or a member chain, not a literal.
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom(AppFont.semibold, size: 17))\n'), [3]);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(Font.custom(fontName, size: 17))\n'), [3]);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom(AppFont.semibold.rawValue, fixedSize: 24))\n'), [3]);
  // Near misses: relativeTo: scales with Dynamic Type, and a literal name still reports.
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom(AppFont.semibold, size: 17, relativeTo: .headline))\n'), []);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(Font.custom(fontName, size: 17, relativeTo: .body))\n'), []);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom("Inter-SemiBold", size: 17))\n'), [3]);
});

test("fixed-text-size catches a .custom font whose size is a constant (issue #1089)", () => {
  const lines = (src) => scanSource(src, "Title.swift", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom("Inter-Bold", size: Theme.titleSize))\n'), [3]);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom(AppFont.bold, size: titleSize))\n'), [3]);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(Font.custom(fontName, size: Theme.Size.title))\n'), [3]);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom("Inter-Bold", size: 17))\n'), [3]);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.system(size: Theme.titleSize))\n'), [3]);
  // relativeTo: scales with Dynamic Type whatever the size is, and an @ScaledMetric size scales too.
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom("Inter-Bold", size: Theme.titleSize, relativeTo: .title))\n'), []);
  assert.deepStrictEqual(lines('import SwiftUI\nText(title)\n  .font(.custom(AppFont.bold, size: titleSize, relativeTo: .title))\n'), []);
  assert.deepStrictEqual(lines('import SwiftUI\nstruct V: View {\n  @ScaledMetric var titleSize = 17\n  var body: some View {\n    Text(title).font(.custom("Inter-Bold", size: titleSize))\n  }\n}\n'), []);
  assert.deepStrictEqual(lines('import SwiftUI\nstruct V: View {\n  @ScaledMetric(relativeTo: .title) private var titleSize: CGFloat = 17\n  var body: some View {\n    Text(title).font(.custom("Inter-Bold", size: titleSize))\n  }\n}\n'), []);
});

test("fixed-text-size catches SwiftUI .dynamicTypeSize pinned or capped at the default size (issue #579)", () => {
  const lines = (src) => scanSource(src, "RootView.swift", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  // Pin to one size, or cap at the default (.large) / below.
  for (const src of [
    "ContentView()\n    .dynamicTypeSize(.large)\n",
    "ContentView()\n    .dynamicTypeSize(DynamicTypeSize.medium)\n",
    "ContentView()\n    .dynamicTypeSize(...DynamicTypeSize.large)\n",
    "ContentView()\n    .dynamicTypeSize(DynamicTypeSize.xSmall ... .large)\n",
    "ContentView()\n    .dynamicTypeSize(... .medium)\n",
    "ContentView()\n    .environment(\\.sizeCategory, .large)\n",
    "ContentView()\n    .environment(\\.dynamicTypeSize, .large)\n",
    "ContentView()\n    .environment(\\.sizeCategory, ContentSizeCategory.extraSmall)\n",
  ]) assert.deepStrictEqual(lines(src), [2], src);
  // Cap above the default still lets text grow; open-ended from-range too.
  for (const src of [
    "ContentView()\n    .dynamicTypeSize(...DynamicTypeSize.accessibility2)\n",
    "ContentView()\n    .dynamicTypeSize(.xLarge ... .accessibility5)\n",
    "ContentView()\n    .dynamicTypeSize(.large...)\n",
    "ContentView()\n    .environment(\\.locale, .current)\n",
  ]) assert.deepStrictEqual(lines(src), [], src);
  // macOS-only files are already skipped by the Swift branch.
  assert.deepStrictEqual(lines("import AppKit\nContentView()\n    .dynamicTypeSize(.large)\n"), []);
  assert.deepStrictEqual(lines("#Preview {\n    ContentView()\n        .environment(\\.sizeCategory, .accessibilityExtraLarge)\n}\n"), []);
  assert.deepStrictEqual(lines("struct ContentView_Previews: PreviewProvider {\n    static var previews: some View {\n        ContentView().dynamicTypeSize(.xxxLarge)\n    }\n}\nContentView()\n    .dynamicTypeSize(.large)\n"), [7]);
});

test("fixed-text-size catches Android style items with fixed dp sizes (issue #460)", () => {
  const lines = (body) => scanSource(`<resources>\n  <style name="Caption">\n${body}\n  </style>\n</resources>\n`, "styles.xml")
    .filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  assert.deepStrictEqual(lines('    <item name="android:textSize">12dp</item>'), [3]);
  // The same units as the attribute form.
  assert.deepStrictEqual(lines('    <item name="android:textSize">12dip</item>'), [3]);
  assert.deepStrictEqual(lines('    <item name="android:textSize">12px</item>'), [3]);
  assert.deepStrictEqual(lines('    <item name="android:textSize">9pt</item>'), [3]);
  assert.deepStrictEqual(lines('    <item name="android:textSize">3mm</item>'), [3]);
  assert.deepStrictEqual(lines('    <item name="android:textSize">0.12in</item>'), [3]);
  assert.deepStrictEqual(
    scanSource('<TextView xmlns:android="http://schemas.android.com/apk/res/android" android:textSize="9pt" />\n', "layout.xml")
      .filter((f) => f.rule === "fixed-text-size").map((f) => f.line),
    [1],
  );
  assert.deepStrictEqual(
    scanSource('<TextView xmlns:android="http://schemas.android.com/apk/res/android" android:textSize="14sp" />\n', "layout.xml")
      .filter((f) => f.rule === "fixed-text-size"),
    [],
  );
  // Whitespace around the value, whitespace before ">" and single-quoted names.
  assert.deepStrictEqual(lines('    <item name="android:textSize"> 12dp </item>'), [3]);
  assert.deepStrictEqual(lines('    <item name="android:textSize" >12dp</item>'), [3]);
  assert.deepStrictEqual(lines("    <item name='android:textSize'>12dp</item>"), [3]);
  assert.deepStrictEqual(lines('    <item name="android:textSize" tools:ignore="SpUsage">12dp</item>'), [3]);
  // Near miss: sp follows the user's text size setting.
  assert.deepStrictEqual(lines('    <item name="android:textSize">12sp</item>'), []);
  assert.deepStrictEqual(lines('    <item name="android:textSize"> 12sp </item>'), []);
  assert.deepStrictEqual(lines('    <item name="android:textSize" tools:ignore="SpUsage">12sp</item>'), []);
  assert.deepStrictEqual(lines('    <item name="android:textColor">#333333</item>'), []);
});

test("fixed-text-size reads Kotlin fontScale = 1f, .dp.toSp() and setTextSize in dp or px (issue #554)", () => {
  const lines = (src) => scanSource(src, "Main.kt").filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  for (const [src, line] of [
    ["CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale = 1f)) {\n  content()\n}\n", 1],
    ["CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale = 1.0f)) {\n  content()\n}\n", 1],
    ["override fun attachBaseContext(newBase: Context) {\n  val config = newBase.resources.configuration\n  config.fontScale = 1f\n}\n", 3],
    ["Text(\"Total\", fontSize = with(LocalDensity.current) { 14.dp.toSp() })\n", 1],
    ["label.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)\n", 1],
    ["label.setTextSize(TypedValue.COMPLEX_UNIT_PX, 14f)\n", 1],
    // CodeRabbit follow-up on PR #701: implicit receivers, nonliteral .dp.toSp()
    // receivers, and imported, unqualified COMPLEX_UNIT_* constants.
    ["TextView(context).apply { setTextSize(TypedValue.COMPLEX_UNIT_PX, 14f) }\n", 1],
    ["TextView(context).apply { setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f) }\n", 1],
    ["label.setTextSize(COMPLEX_UNIT_DIP, 14f)\n", 1],
    ["label.setTextSize(COMPLEX_UNIT_PX, 14f)\n", 1],
    ["val size = 14\nsize.dp.toSp()\n", 2],
    ["val x = (12 + 2).dp.toSp()\n", 1],
    ["val dp = 14.dp\nwith(LocalDensity.current) { dp.toSp() }\n", 2],
    ["TextView(context).apply {\n  setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)\n}\n", 2],
    ["import android.util.TypedValue.COMPLEX_UNIT_PX\nlabel.setTextSize(COMPLEX_UNIT_PX, 14f)\n", 2],
    // Issue #1643: points, millimetres and inches are fixed physical sizes too.
    ["label.setTextSize(TypedValue.COMPLEX_UNIT_PT, 9f)\n", 1],
    ["label.setTextSize(TypedValue.COMPLEX_UNIT_MM, 3f)\n", 1],
    ["label.setTextSize(TypedValue.COMPLEX_UNIT_IN, 0.12f)\n", 1],
    ["label.setTextSize(COMPLEX_UNIT_PT, 9f)\n", 1],
    ["label.setTextSize(COMPLEX_UNIT_MM, 3f)\n", 1],
    ["label.setTextSize(COMPLEX_UNIT_IN, 0.12f)\n", 1],
  ]) assert.deepStrictEqual(lines(src), [line], src);
  // Near misses: sp follows the user's text size setting, and a Density with
  // no fontScale pins nothing.
  for (const src of [
    "label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)\n",
    "textView.textSize = 14f\n",
    "val density = Density(density = 2f)\n",
    "Text(\"Total\", fontSize = 14.sp)\n",
    "Text(\"Hi\", style = MaterialTheme.typography.bodyLarge)\n",
    "CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale = 1.5f)) {\n  content()\n}\n",
    // CodeRabbit follow-up on PR #701: string contents are not code, and SP
    // stays quiet even with an implicit receiver or an imported constant.
    "val example = \"fontScale = 1f\"\n",
    "val s = \"label.setTextSize(TypedValue.COMPLEX_UNIT_PX, 14f)\"\n",
    "TextView(context).apply { setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f) }\n",
    "label.setTextSize(COMPLEX_UNIT_SP, 14f)\n",
    "val mydp = 14\nmydp.toSp()\n",
    "@Preview(name = \"Default\", fontScale = 1f)\n@Composable\nfun DefaultPreview() {}\n",
    "@PreviewFontScale\n@Preview(fontScale = 1.0f, showBackground = true)\n@Composable\nfun ScalePreview() {}\n",
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("fixed-text-size reads Compose's non-scaled sp, a size divided by fontScale (issue #1139)", () => {
  const lines = (src) => scanSource(src, "Type.kt", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  for (const [src, line] of [
    ["val Int.nonScaledSp\n  @Composable get() = (this / LocalDensity.current.fontScale).sp\n", 2],
    ["Text(\"Hi\", fontSize = (14 / LocalDensity.current.fontScale).sp)\n", 1],
    ["textView.textSize = 14f / resources.configuration.fontScale\n", 1],
    ["val size = 14f / density.fontScale\n", 1],
    ["val size = 14f/fontScale\n", 1],
    ["val size = 14f / (context.resources.configuration.fontScale)\n", 1],
  ]) assert.deepStrictEqual(lines(src), [line], src);
  // Reading the scale, a division by something else, and text that is not code stay quiet.
  for (const src of [
    "val large = LocalDensity.current.fontScale > 1.3f\n",
    "val size = fontScale * 14f\n",
    "val half = width / density.density\n",
    "val label = \"14f / fontScale\"\n",
    "// val size = 14f / fontScale\nval ok = 14.sp\n",
    "/* 14f / fontScale */\nval ok = 14.sp\n",
    "val ratio = fontScaleStep / 2\n",
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("fixed-text-size reads Density with the upper-case float suffix (issue #980)", () => {
  const rulesFor = (src) => scanSource(src, "Theme.kt", { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("CompositionLocalProvider(LocalDensity provides Density(1f, 1F)) {}\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("CompositionLocalProvider(LocalDensity provides Density(1f, 1f)) {}\n"), ["fixed-text-size"]);
  // Any other scale still lets text grow.
  assert.deepStrictEqual(rulesFor("CompositionLocalProvider(LocalDensity provides Density(1f, 1.3F)) {}\n"), []);
  assert.deepStrictEqual(rulesFor("val d = Density(2f, fontScale = 1F)\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("val d = Density(2f, fontScale = 1.0F)\n"), ["fixed-text-size"]);
  assert.deepStrictEqual(rulesFor("val d = Density(2f, fontScale = 1.2F)\n"), []);
  assert.deepStrictEqual(rulesFor("@Preview(fontScale = 1F)\n@Composable\nfun P() {}\n"), []);
});

test("fixed-text-size reads a positional Density(..., 1f) fontScale (issue #750)", () => {
  const lines = (src) => scanSource(src, "AppTheme.kt", { kind: "mobile" }).filter((f) => f.rule === "fixed-text-size").map((f) => f.line);
  for (const [src, line] of [
    ["CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1f)) {\n  content()\n}\n", 1],
    ["CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1.0f)) {\n  content()\n}\n", 1],
    // The first argument runs to its own closing parenthesis.
    ["val d = Density(context.resources.displayMetrics.density, 1f)\n", 1],
    ["val d = Density(scale(context, 2f), 1.0f)\n", 1],
  ]) assert.deepStrictEqual(lines(src), [line], src);
  // Near misses: a fixed value other than 1, no font scale at all, a bare
  // variable, a string literal, and a @Preview annotation stay quiet.
  for (const src of [
    "val d = Density(LocalDensity.current.density, 1.3f)\n",
    "val d = Density(LocalDensity.current.density, fontScale)\n",
    "val d = Density(2f)\n",
    "val d = Density(d)\n",
    "val example = \"Density(d, 1f)\"\n",
    "@Preview(showBackground = true, wallpaper = Density(d, 1f))\n@Composable\nfun PreviewOnly() {}\n",
  ]) assert.deepStrictEqual(lines(src), [], src);
});

test("hover-only reads the event name in @HostListener and addEventListener (issue #1090)", () => {
  const lines = (src, file, kind = "mobile") => scanSource(src, file, { kind }).filter((f) => f.rule === "hover-only").map((f) => f.line);
  for (const ev of ["mouseenter", "mouseover", "pointerenter", "pointerover"]) {
    for (const q of ['"', "'"]) {
      const directive = `@Directive({ selector: "[tip]" })\nexport class TipDirective {\n  @HostListener(${q}${ev}${q}) show() {}\n}\n`;
      assert.deepStrictEqual(lines(directive, "tip.directive.ts"), [3], directive);
      const dom = `const el = document.querySelector(".tip");\nel.addEventListener(${q}${ev}${q}, () => open());\n`;
      assert.deepStrictEqual(lines(dom, "tip.ts"), [2], dom);
    }
  }
  // Not hover: click and mouseleave. A hover media query, or a web project, stays quiet too.
  assert.deepStrictEqual(lines('class T {\n  @HostListener("click") open() {}\n}\n', "tip.directive.ts"), []);
  assert.deepStrictEqual(lines('el.addEventListener("mouseleave", close);\n', "tip.ts"), []);
  assert.deepStrictEqual(lines('if (window.matchMedia("(hover: hover)").matches) {\n  el.addEventListener("mouseenter", open);\n}\n', "tip.ts"), []);
  assert.deepStrictEqual(lines('el.addEventListener("mouseenter", open);\n', "tip.ts", "web"), []);
});

test("hover-only catches Vue, Svelte and Angular mouseenter handlers (issue #515)", () => {
  const lines = (src, file, kind = "mobile") => scanSource(src, file, { kind }).filter((f) => f.rule === "hover-only").map((f) => f.line);
  for (const [src, file] of [
    ['<div @mouseenter="show = true">?</div>\n', "Tip.vue"],
    ['<div @mouseover="show = true">?</div>\n', "Tip.vue"],
    ['<div v-on:mouseenter="show = true">?</div>\n', "Tip.vue"],
    ["<div on:mouseenter={open}>?</div>\n", "Tip.svelte"],
    ["<div onmouseenter={open}>?</div>\n", "Tip.svelte"],
    ["<div onmouseover={open}>?</div>\n", "Tip.svelte"],
    ['<div (mouseenter)="show = true">?</div>\n', "tip.component.html"],
    ['<div (mouseover)="show = true">?</div>\n', "tip.component.html"],
  ]) assert.deepStrictEqual(lines(src, file), [1], src);
  for (const [src, file] of [
    ['<div @click="show = true">?</div>\n', "Tip.vue"],
    ['<div @mouseleave="show = false">?</div>\n', "Tip.vue"],
    ["<div on:click={open}>?</div>\n", "Tip.svelte"],
    ['<div (click)="show = true">?</div>\n', "tip.component.html"],
    ['<style>@media (hover: hover) { a:hover { color: red } }</style><div @mouseenter="x">?</div>\n', "Tip.vue"],
  ]) assert.deepStrictEqual(lines(src, file), [], src);
  assert.deepStrictEqual(lines('<div @mouseenter="show = true">?</div>\n', "Tip.vue", "web"), []);
});

test("hover-only catches pointerenter and pointerover handlers (issue #562)", () => {
  const lines = (src, file, kind = "mobile") => scanSource(src, file, { kind }).filter((f) => f.rule === "hover-only").map((f) => f.line);
  for (const [src, file] of [
    ["<Pressable onPointerEnter={() => setShow(true)}>?</Pressable>\n", "Tip.tsx"],
    ["<Pressable onPointerOver={() => setShow(true)}>?</Pressable>\n", "Tip.tsx"],
    ['<div @pointerenter="show = true">?</div>\n', "Tip.vue"],
    ['<div @pointerover="show = true">?</div>\n', "Tip.vue"],
    ['<div v-on:pointerenter="show = true">?</div>\n', "Tip.vue"],
    ["<div on:pointerenter={open}>?</div>\n", "Tip.svelte"],
    ["<div onpointerenter={open}>?</div>\n", "Tip.svelte"],
    ["<div onpointerover={open}>?</div>\n", "Tip.svelte"],
    ['<div (pointerenter)="show = true">?</div>\n', "tip.component.html"],
    ['<div (pointerover)="show = true">?</div>\n', "tip.component.html"],
  ]) assert.deepStrictEqual(lines(src, file), [1], src);
  for (const [src, file] of [
    ["<Pressable onPointerDown={press}>?</Pressable>\n", "Tip.tsx"],
    ["<Pressable onPointerUp={press}>?</Pressable>\n", "Tip.tsx"],
    ["<Pressable onPointerLeave={() => setShow(false)}>?</Pressable>\n", "Tip.tsx"],
    ['<div @pointerdown="show = true">?</div>\n', "Tip.vue"],
    ['<style>@media (hover: hover) { a:hover { color: red } }</style><div @pointerenter="x">?</div>\n', "Tip.vue"],
  ]) assert.deepStrictEqual(lines(src, file), [], src);
  assert.deepStrictEqual(lines("<Pressable onPointerEnter={() => setShow(true)}>?</Pressable>\n", "Tip.tsx", "web"), []);
});

test("zoom-disabled reads the iOS gesturestart preventDefault that blocks pinch zoom (issue #1148)", () => {
  const lines = (src, file = "main.js") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "zoom-disabled").map((f) => f.line);
  // The issue's repro: cancelling Safari's gesture events stops pinch zoom on iPhone.
  assert.deepStrictEqual(lines('document.addEventListener("gesturestart", (e) => e.preventDefault());\n'), [1]);
  assert.deepStrictEqual(lines('document.addEventListener("gesturechange", function (event) {\n  event.preventDefault();\n});\n'), [1]);
  assert.deepStrictEqual(lines("window.addEventListener('gestureend', e => { e.preventDefault() }, { passive: false });\n"), [1]);
  assert.deepStrictEqual(lines("useEffect(() => {\n  document.body.addEventListener(`gesturestart`, (e) => e.preventDefault());\n}, []);\n", "App.tsx"), [2]);
  assert.deepStrictEqual(lines('<script>\n  document.addEventListener("gesturestart", (e) => e.preventDefault());\n</script>\n', "index.html"), [2]);
  // The same snippet on the root element blocks pinch zoom too (issue #1438).
  assert.deepStrictEqual(lines('document.documentElement.addEventListener("gesturestart", (e) => e.preventDefault());\n'), [1]);
  assert.deepStrictEqual(lines("document.documentElement.addEventListener('gesturechange', (e) => { e.preventDefault(); }, { passive: false });\n"), [1]);
  // The viewport form still reports.
  assert.deepStrictEqual(lines('<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">\n', "index.html"), [1]);
  // A listener that watches the gesture without cancelling it, or another element's gesture, stays quiet.
  assert.deepStrictEqual(lines('document.addEventListener("gesturestart", () => setPinching(true));\n'), []);
  assert.deepStrictEqual(lines('canvas.addEventListener("gesturestart", (e) => e.preventDefault());\n'), []);
  assert.deepStrictEqual(lines('document.addEventListener("touchstart", (e) => e.preventDefault());\n'), []);
  // A named handler defined in the file is read too, and a ")" inside a regex doesn't end the call.
  assert.deepStrictEqual(lines('function stop(e) { e.preventDefault(); }\ndocument.addEventListener("gesturestart", stop);\n'), [2]);
  assert.deepStrictEqual(lines('const block = (e) => e.preventDefault();\nwindow.addEventListener("gesturechange", block, { passive: false });\n'), [2]);
  assert.deepStrictEqual(lines('const watch = (e) => setPinching(true);\ndocument.addEventListener("gesturestart", watch);\n'), []);
  assert.deepStrictEqual(lines('document.addEventListener("gesturestart", e => { const re = /[)]/; e.preventDefault(); });\n'), [1]);
  // preventDefault() written inside a string is not a call.
  assert.deepStrictEqual(lines('document.addEventListener("gesturestart", () => console.log("event.preventDefault()"));\n'), []);
});

test("zoom-disabled reads the touchmove pinch cancel that blocks zoom (issue #1318)", () => {
  const lines = (src, file = "main.js") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "zoom-disabled").map((f) => f.line);
  // The issue's repro: Safari's touch event carries a scale, and two fingers down is the pinch.
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (event) => {\n  if (event.scale !== 1) event.preventDefault();\n}, { passive: false });\n'), [1]);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", function (e) {\n  if (e.touches.length > 1) e.preventDefault();\n}, { passive: false });\n'), [1]);
  assert.deepStrictEqual(lines("window.addEventListener('touchmove', (e) => { if (e.scale != 1) e.preventDefault(); }, { passive: false });\n"), [1]);
  assert.deepStrictEqual(lines("useEffect(() => {\n  document.body.addEventListener(`touchmove`, (e) => { if (e.scale > 1) e.preventDefault(); }, { passive: false });\n}, []);\n", "App.tsx"), [2]);
  // A named handler defined in the file is read too.
  assert.deepStrictEqual(lines('function blockPinch(e) { if (e.touches.length > 1) e.preventDefault(); }\ndocument.addEventListener("touchmove", blockPinch, { passive: false });\n'), [2]);
  // Another element's touchmove, a listener that never cancels, and a plain scroll lock stay quiet.
  assert.deepStrictEqual(lines('canvas.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });\n'), []);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => setY(e.touches[0].clientY));\n'), []);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });\n'), []);
  // The cancel has to come behind the check, and still be a call, not a logged string.
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => { e.preventDefault(); if (e.scale !== 1) reset(); });\n'), []);
  assert.deepStrictEqual(lines('const lock = (e) => e.preventDefault();\ndocument.addEventListener("touchmove", lock, { passive: false });\n'), []);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => { if (e.scale !== 1) console.log("e.preventDefault()"); });\n'), []);
  // A cancel in the else branch stops one-finger scrolling during a drag, not the pinch.
  assert.deepStrictEqual(lines('const preventScroll = (e) => {\n  if (e.touches.length > 1) cancel();\n  else if (armed) e.preventDefault();\n};\ndocument.addEventListener("touchmove", preventScroll, { passive: false });\n'), []);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) { e.preventDefault(); } else { move(e); } }, { passive: false });\n'), [1]);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); elsewhere(); }, { passive: false });\n'), [1]);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) { if (x) a(); else b(); e.preventDefault(); } }, { passive: false });\n'), [1]);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) { reset(); } else { move(e); } e.preventDefault(); }, { passive: false });\n'), [1]);
  assert.deepStrictEqual(lines('document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) stop(); else if (a) move(); else e.preventDefault(); }, { passive: false });\n'), []);
});

test("zoom-disabled reads page-level touch-action without pinch zoom (issue #1196)", () => {
  const hits = (source, file = "index.html") => scanSource(source, file, { kind: "web" }).filter((f) => f.rule === "zoom-disabled");
  for (const [source, file, line] of [
    ["html, body { touch-action: pan-x pan-y; }", "global.css", 1],
    ["body {\n  touch-action: none;\n  .card { color: red; }\n}", "global.css", 2],
    ["body {\n  .card { color: red; }\n  touch-action: pan-y;\n}", "global.scss", 3],
    ["@media (width > 0px) {\n  :root {\n    Touch-Action: NONE !important;\n  }\n}", "global.scss", 3],
    ["<style>\nbody { touch-action: pan-x pan-y; }\n</style>", "index.html", 2],
    ["<style>* { touch-action: pan-y; }</style>", "index.html", 1],
    ['<meta name="viewport" content="width=device-width, user-scalable=no">', "index.html", 1],
  ]) {
    assert.deepStrictEqual(hits(source, file).map((f) => f.line), [line], source);
  }
  for (const source of [
    "<style>body { touch-action: auto; }</style>",
    "<style>body { touch-action: manipulation; }</style>",
    "<style>body { touch-action: pan-x pinch-zoom; }</style>",
    "<style>.carousel { touch-action: pan-y; }</style>",
    "<style>body .carousel, html.special { touch-action: none; }</style>",
    "<style>.carousel { * { touch-action: none; } }</style>",
    "<style>body { .card { touch-action: none; } }</style>",
    '<style>body { --touch-action: none; content: "; touch-action: none;"; }</style>',
    '<script>const style = "body { touch-action: none; }";</script>',
  ]) {
    assert.deepStrictEqual(hits(source), [], source);
  }
});

test("zoom-disabled reads user-scalable=false and any letter case (issue #514)", () => {
  // Issue #514: browsers read any user-scalable keyword but yes as no, and viewport keys and values ignore case.
  const lines = (content) =>
    scanSource(`<meta name="viewport" content="width=device-width, ${content}">\n`, "index.html", { kind: "web" })
      .filter((f) => f.rule === "zoom-disabled")
      .map((f) => f.line);
  for (const content of ["user-scalable=false", "user-scalable=NO", "USER-SCALABLE=no", "User-Scalable = False", "maximum-scale=0.5", "maximum-scale=.8", "maximum-scale=0"]) {
    assert.deepStrictEqual(lines(content), [1], content);
  }
  for (const content of ["user-scalable=yes", "user-scalable=1", "user-scalable=device-width", "USER-SCALABLE=YES", "USER-SCALABLE=01", "MAXIMUM-SCALE=1e1", "maximum-scale=1.5", "maximum-scale=2"]) {
    assert.deepStrictEqual(lines(content), [], content);
  }
  assert.deepStrictEqual(scanSource('export const viewport = { maximumScale: 0.5 };\n', "layout.tsx", { kind: "web" }).map((f) => f.rule), ["zoom-disabled"]);
  assert.deepStrictEqual(scanSource('export const viewport = { maximumScale: "1" };\n', "layout.tsx", { kind: "web" }).map((f) => f.rule), ["zoom-disabled"]);
  assert.deepStrictEqual(scanSource('export const viewport = { "userScalable": "no" };\n', "layout.tsx", { kind: "web" }).map((f) => f.rule), ["zoom-disabled"]);
  assert.deepStrictEqual(scanSource("export const viewport = { userScalable: `no` };\n", "layout.tsx", { kind: "web" }).map((f) => f.rule), ["zoom-disabled"]);
  assert.deepStrictEqual(scanSource("export const viewport = { maximumScale: `1` };\n", "layout.tsx", { kind: "web" }).map((f) => f.rule), ["zoom-disabled"]);
  assert.deepStrictEqual(scanSource('export const viewport = { "maximumScale": 1 };\n', "layout.tsx", { kind: "web" }).map((f) => f.rule), ["zoom-disabled"]);
  assert.deepStrictEqual(scanSource("export const viewport = { userScalable: 0 };\n", "layout.tsx", { kind: "web" }).map((f) => f.rule), ["zoom-disabled"]);
  assert.deepStrictEqual(scanSource("export const viewport = { maximumScale: 2 };\n", "layout.tsx", { kind: "web" }).map((f) => f.rule), []);
  assert.deepStrictEqual(scanSource("export const viewport = { userScalable: true };\n", "layout.tsx", { kind: "web" }).map((f) => f.rule), []);
  // An attribute that only ends in the key is not a viewport setting.
  const tag = (attr) => scanSource(`<div ${attr}></div>\n`, "index.html", { kind: "web" }).filter((f) => f.rule === "zoom-disabled");
  assert.deepStrictEqual(tag("data-user-scalable=no"), []);
  assert.deepStrictEqual(tag("DATA-MAXIMUM-SCALE=1"), []);
});

test("back-gesture ignores fullScreenGestureEnabled: false, the React Navigation default (issue #569)", () => {
  const lines = (src) => scanSource(src, "App.tsx", { kind: "mobile" }).filter((f) => f.rule === "back-gesture").map((f) => f.line);
  assert.deepStrictEqual(lines('<Stack.Screen name="Gallery" options={{ fullScreenGestureEnabled: false }} />\n'), []);
  assert.deepStrictEqual(lines('<Stack.Screen name="Gallery" options={{ "fullScreenGestureEnabled": false }} />\n'), []);
  assert.deepStrictEqual(lines('<Stack.Screen fullScreenGestureEnabled={false} />\n'), []);
  assert.deepStrictEqual(lines("options.fullScreenGestureEnabled = false;\n"), []);
  assert.deepStrictEqual(lines('<Stack.Screen name="Gallery" options={{ fullScreenGestureEnabled: true }} />\n'), []);
  assert.deepStrictEqual(lines('<Stack.Screen name="Checkout" options={{ gestureEnabled: false }} />\n'), [1]);
  assert.deepStrictEqual(lines('<Stack.Screen name="Checkout" options={{ "gestureEnabled": false }} />\n'), [1]);
  assert.deepStrictEqual(lines("<Stack.Screen name=\"Pay\" options={{ 'gestureEnabled': false }} />\n"), [1]);
  assert.deepStrictEqual(lines('<Stack.Screen gestureEnabled={false} />\n'), [1]);
  assert.deepStrictEqual(lines("options.gestureEnabled = false;\n"), [1]);
  assert.deepStrictEqual(lines('<Stack.Screen name="Checkout" options={{ gestureEnabled: false, fullScreenGestureEnabled: false }} />\n'), [1]);
});

test("back-gesture catches UIKit navigation item back-button hiding (issue #517)", () => {
  const hits = (source) => scanSource(source, "DetailViewController.swift", { kind: "mobile" })
    .filter((finding) => finding.rule === "back-gesture")
    .map((finding) => finding.line);
  assert.deepStrictEqual(hits("navigationItem.hidesBackButton = true\n"), [1]);
  assert.deepStrictEqual(hits("self.navigationItem.hidesBackButton = true\n"), [1]);
  assert.deepStrictEqual(hits("hidesBackButton = true\n"), [1]);
  assert.deepStrictEqual(hits("setHidesBackButton(true, animated: true)\n"), [1]);
  assert.deepStrictEqual(hits("self.navigationItem.setHidesBackButton(true, animated: false)\n"), [1]);
  assert.deepStrictEqual(hits(".navigationBarBackButtonHidden(true)\n"), [1]);
  assert.deepStrictEqual(hits("navigationItem.hidesBackButton = false\n"), []);
  assert.deepStrictEqual(hits("navigationItem.setHidesBackButton(false, animated: true)\n"), []);
  assert.deepStrictEqual(hits("// navigationItem.hidesBackButton = true\n"), []);
  assert.deepStrictEqual(hits("otherNavigationItem.hidesBackButton = true\n"), []);
});

test("back-gesture catches Kotlin onKeyDown and onKeyUp that swallow KEYCODE_BACK (issue #720)", () => {
  const lines = (src, file = "MainActivity.kt") => scanSource(src, file, { kind: "mobile" })
    .filter((f) => f.rule === "back-gesture").map((f) => f.line);
  const keyDown = [
    "class MainActivity : ComponentActivity() {",
    "    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {",
    "        if (keyCode == KeyEvent.KEYCODE_BACK) return true",
    "        return super.onKeyDown(keyCode, event)",
    "    }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(keyDown), [2]);
  assert.deepStrictEqual(lines(keyDown.replace("onKeyDown", "onKeyUp")), [2]);
  const whenBranch = [
    "override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {",
    "    return when (keyCode) {",
    "        KeyEvent.KEYCODE_VOLUME_DOWN -> { adjustVolume(); true }",
    "        KeyEvent.KEYCODE_BACK -> true",
    "        else -> super.onKeyDown(keyCode, event)",
    "    }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(whenBranch), [1]);
  assert.deepStrictEqual(lines("override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean = when (keyCode) {\n    KEYCODE_BACK -> true\n    else -> false\n}\n"), [1]);
  assert.deepStrictEqual(lines(keyDown.replace("KeyEvent.KEYCODE_BACK", "KeyEvent.KEYCODE_VOLUME_DOWN")), []);
  assert.deepStrictEqual(lines(keyDown.replace("override fun onKeyDown", "fun onKeyDown")), []);
  const preIme = [
    "class SearchField(context: Context) : AppCompatEditText(context) {",
    "    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean = super.onKeyDown(keyCode, event)",
    "    override fun onKeyPreIme(keyCode: Int, event: KeyEvent?): Boolean {",
    "        if (keyCode == KeyEvent.KEYCODE_BACK) clearFocus()",
    "        return super.onKeyPreIme(keyCode, event)",
    "    }",
    "}",
  ].join("\n");
  assert.deepStrictEqual(lines(preIme), []);
  const volumeThenBack = [
    "override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {",
    "    if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) return true",
    "    return super.onKeyDown(keyCode, event)",
    "}",
    "fun onBack(keyCode: Int) = keyCode == KeyEvent.KEYCODE_BACK",
  ].join("\n");
  assert.deepStrictEqual(lines(volumeThenBack), []);
});

test("decorative-blob reads the native blurred circle (issue #982, #983, #984)", () => {
  const rulesFor = (src, file) => scanSource(src, file, { kind: "mobile" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("Circle().fill(Color.indigo.opacity(0.4)).frame(width: 320, height: 320).blur(radius: 80)\n", "Hero.swift"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("Circle().fill(Color(0xFF6366F1)).frame(width: 300, height: 300).blur(radius: 60)\n", "Hero.swift"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("Circle().fill(Color(0xFF9E9E9E)).frame(width: 300, height: 300).blur(radius: 60)\n", "Hero.swift"), []);
  assert.deepStrictEqual(rulesFor("Circle().foregroundStyle(.indigo.opacity(0.4)).frame(width: 300, height: 300).blur(radius: 60)\n", "Style.swift"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("Ellipse().foregroundColor(.indigo).frame(width: 300, height: 300).blur(radius: 60)\n", "Style.swift"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("Circle().foregroundStyle(.gray).frame(width: 300, height: 300).blur(radius: 60)\n", "Style.swift"), []);
  assert.deepStrictEqual(rulesFor("Circle().foregroundStyle(.indigo).blur(radius: 4)\n", "Style.swift"), []);
  assert.deepStrictEqual(rulesFor("Box(Modifier.size(240.dp).blur(80.dp).background(Color.Indigo, CircleShape))\n", "Hero.kt"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 60, sigmaY: 60), child: Container(width: 240, height: 240, decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.indigo)))\n", "Hero.dart"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 60, sigmaY: 60), child: Container(width: 240, height: 240, decoration: BoxDecoration(shape: BoxShape.circle, color: Color(0xFF8B5CF6))))\n", "Hero.dart"), ["decorative-blob"]);
  // A neutral fill and a small blur stay quiet.
  assert.deepStrictEqual(rulesFor("Circle().fill(Color.gray.opacity(0.2)).frame(width: 320, height: 320).blur(radius: 80)\n", "Hero.swift"), []);
  assert.deepStrictEqual(rulesFor("Circle().fill(Color.indigo).blur(radius: 4)\n", "Hero.swift"), []);
  for (const c of ["Colors.grey.shade300", "Colors.blueGrey", "Colors.black12", "Colors.white", "Color(0xFF9E9E9E)"]) {
    assert.deepStrictEqual(rulesFor(`ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 60, sigmaY: 60), child: Container(width: 240, height: 240, decoration: BoxDecoration(shape: BoxShape.circle, color: ${c})))\n`, "Hero.dart"), [], c);
  }
  // A Compose blob colored with a hex Color(0xFF...) reports like a named color; a gray hex stays quiet (issue #1637)
  assert.deepStrictEqual(rulesFor("Box(Modifier.size(240.dp).blur(80.dp).background(Color(0xFF6366F1), CircleShape))\n", "Hero.kt"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("Box(Modifier.size(240.dp).blur(80.dp).background(Color(0xFF8B5CF6).copy(alpha = 0.4f), CircleShape))\n", "Hero.kt"), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor("Box(Modifier.size(240.dp).blur(80.dp).background(Color(0xFF9E9E9E), CircleShape))\n", "Hero.kt"), []);
  // only the background's own color counts, not a saturated hex later on the line
  assert.deepStrictEqual(rulesFor('Box(Modifier.size(240.dp).blur(80.dp).background(Color(0xFF9E9E9E), CircleShape)) { Text("x", color = Color(0xFF6366F1)) }\n', "Hero.kt"), []);
});

test("decorative-blob flags blurred colored blobs and stays quiet otherwise (issue #393)", () => {
  const blobLines = (src) =>
    scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => f.line);
  const hero = `export const Hero = () => (
  <div className="relative">
    <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-purple-500/30 blur-3xl" />
    <div className="pointer-events-none absolute right-0 top-1/3 size-96 rounded-full bg-indigo-400 opacity-20 blur-[120px]" />
  </div>
);
`;
  assert.deepStrictEqual(blobLines(hero), [3, 4]);
  assert.deepStrictEqual(blobLines(`<div className="backdrop-blur-xl rounded-full bg-white/10" />\n`), []);
  assert.deepStrictEqual(blobLines(`<img className="absolute inset-0 blur-sm" src="a.jpg" />\n`), []);
  assert.deepStrictEqual(blobLines(`<div className="absolute rounded-full blur-3xl bg-zinc-200" />\n`), []);
  assert.deepStrictEqual(blobLines(`<img className="absolute inset-0 blur-2xl" src="a.jpg" />\n`), []);
  assert.deepStrictEqual(blobLines(`<div className="absolute rounded-full bg-white bg-opacity-50 blur-3xl" />\n`), []);
  assert.deepStrictEqual(blobLines(`<div className="absolute rounded-full bg-purple-500/30 blur-[3rem]" />\n`), [1]);
  assert.deepStrictEqual(blobLines(`<div className="absolute rounded-full bg-purple-500/30 blur-[2.5rem]" />\n`), [1]);
  assert.deepStrictEqual(blobLines(`<div className="absolute rounded-full bg-purple-500/30 blur-[2rem]" />\n`), []);
  // Vue :class and Angular [ngClass] (#1646).
  const webBlobLines = (src, file) =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => f.line);
  assert.deepStrictEqual(
    webBlobLines(`<template>\n  <section class="relative">\n    <div :class="['absolute -top-24 h-72 w-72 rounded-full bg-purple-500 blur-3xl', glowClass]" />\n  </section>\n</template>\n`, "Hero.vue"),
    [3],
  );
  assert.deepStrictEqual(
    webBlobLines(`<section class="relative">\n  <div [ngClass]="{ 'absolute -top-24 h-72 w-72 rounded-full bg-purple-500 blur-3xl': showGlow }"></div>\n</section>\n`, "hero.component.html"),
    [2],
  );
  assert.deepStrictEqual(
    webBlobLines(`<template>\n  <div :class="['absolute rounded-full bg-gray-400 blur-3xl', glowClass]" />\n  <div :class="['absolute rounded-full bg-purple-500 blur-sm', glowClass]" />\n</template>\n`, "Hero.vue"),
    [],
  );
});

test("decorative-blob reads shadcn theme colors like bg-primary/20 (issue #712)", () => {
  const blobLines = (src) =>
    scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => f.line);
  const blob = (bg, blur = "blur-3xl") => `<div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 rounded-full ${bg} ${blur}" />\n`;
  for (const bg of ["bg-primary/20", "bg-primary", "bg-destructive/30"]) {
    assert.deepStrictEqual(blobLines(blob(bg)), [1], bg);
  }
  assert.deepStrictEqual(blobLines(blob("bg-primary", "blur-[100px]")), [1]);
  // Neutral surface tokens stay quiet, and so does a small blur.
  for (const bg of ["bg-background", "bg-foreground/10", "bg-muted", "bg-card", "bg-popover", "bg-border", "bg-secondary", "bg-white/10", "bg-black/20", "bg-primary-foreground"]) {
    assert.deepStrictEqual(blobLines(blob(bg)), [], bg);
  }
  assert.deepStrictEqual(blobLines(blob("bg-primary/20", "blur-sm")), []);
});

test("decorative-blob reads a blob split across the strings of one cn() call", () => {
  const blobLines = (call) =>
    scanSource(
      `import { cn } from "@/lib/utils";\nexport const Hero = () => (\n  <section className="relative">\n    <div className={${call}} />\n  </section>\n);\n`,
      "Hero.tsx",
      { kind: "web" },
    )
      .filter((f) => f.rule === "decorative-blob")
      .map((f) => f.line);
  // Reported once per call, on the call's line.
  assert.deepStrictEqual(blobLines('cn("pointer-events-none absolute -top-40 h-96 w-96 rounded-full blur-3xl", "bg-primary/20")'), [4]);
  assert.deepStrictEqual(blobLines('clsx("absolute h-72 w-72 rounded-full", "bg-[#8b5cf6]/30 blur-3xl")'), [4]);
  assert.deepStrictEqual(blobLines('twMerge("absolute rounded-full blur-3xl", "bg-gradient-to-tr from-sky-400 to-emerald-400", "opacity-30")'), [4]);
  // Quiet: a neutral color, a small blur, or no positioning anywhere in the call.
  assert.deepStrictEqual(blobLines('cn("absolute h-96 w-96 rounded-full blur-3xl", "bg-muted")'), []);
  assert.deepStrictEqual(blobLines('cn("absolute h-96 w-96 rounded-full blur-sm", "bg-primary/20")'), []);
  assert.deepStrictEqual(blobLines('cn("h-96 w-96 rounded-full blur-3xl", "bg-primary/20")'), []);
});

test("decorative-blob reads an arbitrary Tailwind background color", () => {
  const rulesFor = (src) => scanSource(src, "a.tsx").map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<div className="absolute h-72 w-72 rounded-full bg-[#8b5cf6] blur-3xl" />\n'), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor('<div className="absolute h-72 w-72 rounded-full bg-[#8b5cf6]/30 blur-3xl" />\n'), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor('<div className="absolute h-72 w-72 rounded-full bg-[rgb(139,92,246)]/30 blur-3xl" />\n'), ["decorative-blob"]);
  assert.deepStrictEqual(rulesFor('<div className="absolute h-72 w-72 rounded-full bg-[oklch(0.6_0.2_270)]/30 blur-3xl" />\n'), ["decorative-blob"]);
  // A gray or near-white hex is a neutral surface, and the other parts are still required.
  assert.deepStrictEqual(rulesFor('<div className="absolute h-72 w-72 rounded-full bg-[#9ca3af]/30 blur-3xl" />\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="absolute h-72 w-72 rounded-full bg-[#ffffff]/10 blur-3xl" />\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="absolute h-72 w-72 rounded-full bg-[#8b5cf6]" />\n'), []);
});

test("decorative-blob flags gradient-colored blobs like bg-gradient-to-tr from-sky-400 (issue #852)", () => {
  const blobLines = (src) =>
    scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => f.line);
  const blob = (bg, blur = "blur-3xl") => `<div className="absolute -top-24 left-1/2 size-96 rounded-full ${bg} opacity-30 ${blur}" />\n`;
  for (const bg of [
    "bg-gradient-to-tr from-sky-400 to-emerald-400",
    "bg-linear-to-tr from-sky-400 to-emerald-400",
    "bg-radial from-amber-300 to-transparent",
    "bg-gradient-to-r from-transparent via-rose-500/30 to-transparent",
    "bg-gradient-to-r from-primary/20 to-transparent",
    "bg-linear-to-b from-destructive/30 to-transparent",
  ]) {
    assert.deepStrictEqual(blobLines(blob(bg)), [1], bg);
  }
  assert.deepStrictEqual(blobLines(blob("bg-radial from-amber-300 to-transparent", "blur-[100px]")), [1]);
  // Gray/neutral stops stay quiet, and so do missing rounded-full, positioning, or large blur.
  for (const bg of [
    "bg-gradient-to-tr from-zinc-100 to-zinc-300",
    "bg-linear-to-r from-slate-200 via-gray-300 to-neutral-400",
    "bg-radial from-white to-transparent",
    "bg-gradient-to-r from-stone-200 to-black/10",
    "bg-gradient-to-r from-primary-foreground to-secondary",
    "from-sky-400 to-emerald-400",
  ]) {
    assert.deepStrictEqual(blobLines(blob(bg)), [], bg);
  }
  assert.deepStrictEqual(blobLines(blob("bg-gradient-to-tr from-sky-400 to-emerald-400", "blur-sm")), []);
  assert.deepStrictEqual(blobLines(`<div className="relative size-96 rounded-full bg-gradient-to-tr from-sky-400 to-emerald-400 blur-3xl" />\n`), []);
  assert.deepStrictEqual(blobLines(`<div className="absolute size-96 bg-gradient-to-tr from-sky-400 to-emerald-400 blur-3xl" />\n`), []);
});

test("decorative-blob flags gradient blobs with arbitrary color stops like from-[#ff80b5] to-[#9089fc] (issue #1093)", () => {
  const blobLines = (src) =>
    scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => f.line);
  const blob = (bg) => `<div className="absolute -top-40 left-1/2 size-96 rounded-full ${bg} opacity-30 blur-3xl" />\n`;
  for (const bg of [
    "bg-gradient-to-tr from-[#ff80b5] to-[#9089fc]",
    "bg-linear-to-tr from-[#ff80b5] to-[#9089fc]",
    "bg-gradient-to-tr from-pink-400 to-indigo-400",
    "bg-gradient-to-r from-transparent via-[rgb(124,58,237)] to-transparent",
    "bg-gradient-to-r from-transparent via-[rgb(124_58_237)] to-transparent",
    "bg-radial from-transparent to-[#9089fc]/40",
  ]) {
    assert.deepStrictEqual(blobLines(blob(bg)), [1], bg);
  }
  // Gray or near-white arbitrary stops stay quiet, and so does a stop without a gradient utility.
  for (const bg of [
    "bg-gradient-to-tr from-[#e5e7eb] to-[#d1d5db]",
    "bg-linear-to-r from-[#ffffff] to-[rgb(209,213,219)]",
    "bg-radial from-[#f9fafb] to-transparent",
    "from-[#ff80b5] to-[#9089fc]",
  ]) {
    assert.deepStrictEqual(blobLines(blob(bg)), [], bg);
  }
});

test("decorative-blob flags plain CSS blobs in stylesheets and style blocks (issue #574)", () => {
  const blob = (src, file) =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => f.rule);
  const cssBlob = `.blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  background: #7c3aed;
}
`;
  assert.deepStrictEqual(blob(cssBlob, "hero.css"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(`<style jsx>{\`\n${cssBlob}\`}</style>`, "Hero.tsx"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(`const Blob = styled.div\`\n${cssBlob.slice(cssBlob.indexOf("{") + 1, cssBlob.lastIndexOf("}"))}\`;`, "Blob.tsx"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(`<style jsx>{\`\n${cssBlob.replace("#7c3aed", "#e5e7eb")}\`}</style>`, "Hero.tsx"), []);
  assert.deepStrictEqual(blob(`<style jsx>{\`\n${cssBlob.replace("filter: blur", "backdrop-filter: blur")}\`}</style>`, "Hero.tsx"), []);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "3rem"), "hero.css"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "2rem"), "hero.css"), []);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "var(--blur-3xl)"), "hero.css"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "var(--blur-2xl)"), "hero.css"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "theme(blur.3xl)"), "hero.css"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "theme('blur.2xl')"), "hero.css"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "var(--blur-xl)"), "hero.css"), []);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "var(--blur-sm)"), "hero.css"), []);
  assert.deepStrictEqual(blob(cssBlob.replace("80px", "var(--my-blur)"), "hero.css"), []);
  assert.deepStrictEqual(blob(cssBlob, "hero.scss"), ["decorative-blob"]);
  assert.deepStrictEqual(blob(cssBlob, "hero.less"), ["decorative-blob"]);
  assert.deepStrictEqual(
    blob(
      `<template><div class="blob" /></template>
<style>
.blob { position: absolute; border-radius: 9999px; filter: blur(64px); background: rgb(236 72 153 / 0.4); }
</style>
`,
      "Hero.vue",
    ),
    ["decorative-blob"],
  );
  assert.deepStrictEqual(
    blob(
      `<div class="blob"></div>
<style>
.blob { position: fixed; border-radius: 50%; filter: blur(80px); background: #7c3aed; }
</style>
`,
      "Hero.svelte",
    ),
    ["decorative-blob"],
  );
  assert.deepStrictEqual(
    blob(
      `---
const title = "Hero";
---
<div class="blob"></div>
<style>
.blob { position: absolute; border-radius: 50%; filter: blur(80px); background: #7c3aed; }
</style>
`,
      "Hero.astro",
    ),
    ["decorative-blob"],
  );
  // Tailwind path still works.
  assert.deepStrictEqual(blob(`<div className="absolute rounded-full blur-3xl bg-violet-500/30" />\n`, "Hero.tsx"), ["decorative-blob"]);
  // Near misses stay quiet.
  assert.deepStrictEqual(blob(`.blob { position: absolute; border-radius: 50%; filter: blur(8px); background: #7c3aed; }\n`, "a.css"), []);
  assert.deepStrictEqual(blob(`.blob { position: absolute; border-radius: 50%; backdrop-filter: blur(80px); background: #7c3aed; }\n`, "a.css"), []);
  assert.deepStrictEqual(blob(`.blob { position: absolute; border-radius: 50%; filter: blur(80px); background: #e5e7eb; }\n`, "a.css"), []);
  assert.deepStrictEqual(blob(`.blob { position: absolute; border-radius: 8px; filter: blur(80px); background: #7c3aed; }\n`, "a.css"), []);
  assert.deepStrictEqual(blob(`.blob { border-radius: 50%; filter: blur(80px); background: #7c3aed; }\n`, "a.css"), []);
  // CSS comments, ordinary JS strings, generics/.attrs(), interpolations, and hit line inside template body.
  assert.deepStrictEqual(blob(`/*\n.blob { position: absolute; border-radius: 50%; filter: blur(80px); background: #7c3aed; }\n*/\n`, "a.css"), []);
  assert.deepStrictEqual(blob(`const ex = "styled.div\`position: absolute; border-radius: 50%; filter: blur(80px); background: #7c3aed;\`";\n`, "Ex.tsx"), []);
  assert.deepStrictEqual(blob(`const B = styled.div\`position: absolute; border-radius: 50%; filter: blur(\${blurAmount}); background: #7c3aed;\`;\n`, "Ex.tsx"), []);
  const lines = (src, file) =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => f.line);
  assert.deepStrictEqual(
    lines(`const B = styled.div.attrs({ "aria-hidden": true })<{ $hue: string }>\`\n  position: \${\`absolute\`};\n  position: absolute;\n  border-radius: 50%;\n  filter: blur(80px);\n  background: #7c3aed;\n\`;\n`, "Blob.tsx"),
    [2],
  );
  assert.deepStrictEqual(
    lines(`const hasTick = (s: string) => /\`/.test(s);\nconst B = styled.div\`\n  position: absolute;\n  border-radius: 50%;\n  filter: blur(80px);\n  background: #7c3aed;\n\`;\n`, "RegexBefore.tsx"),
    [3],
  );
  assert.deepStrictEqual(
    lines(`const cls = \`hero \${css\`\n  position: absolute;\n  border-radius: 50%;\n  filter: blur(80px);\n  background: #7c3aed;\n\`}\`;\n`, "NestedCss.tsx"),
    [2],
  );
  // A Tailwind @apply line is the same class list as a class string (issue #1570).
  const applyBlob = (classes) => `.hero-glow {\n  @apply ${classes};\n}\n`;
  assert.deepStrictEqual(
    lines(applyBlob("absolute -top-24 left-1/2 -z-10 h-96 w-96 rounded-full bg-purple-500 opacity-30 blur-3xl"), "app.css"),
    [2],
  );
  assert.deepStrictEqual(lines(applyBlob("absolute rounded-full bg-[#8b5cf6]/30 blur-[80px]"), "app.css"), [2]);
  assert.deepStrictEqual(lines(applyBlob("absolute rounded-full bg-purple-500 blur-3xl"), "app.scss"), [2]);
  assert.deepStrictEqual(blob(applyBlob("absolute rounded-full bg-gray-300 blur-3xl"), "app.css"), []);
  assert.deepStrictEqual(blob(applyBlob("absolute rounded-full bg-purple-500 blur-sm"), "app.css"), []);
  assert.deepStrictEqual(blob(applyBlob("absolute rounded-full bg-purple-500 backdrop-blur-3xl"), "app.css"), []);
  // One blob reports once when the @apply sits inside a class string.
  assert.deepStrictEqual(
    blob("const css = `.glow { @apply absolute rounded-full bg-purple-500 blur-3xl; }`;\n", "glow.ts"),
    ["decorative-blob"],
  );
  // A quote pair that only covers the start of an @apply does not hide its classes.
  assert.deepStrictEqual(
    blob(".glow::before { content: \"I'm\"; @apply font-['Inter'] absolute rounded-full bg-purple-500 blur-3xl; }\n", "app.css"),
    ["decorative-blob"],
  );
});


test("decorative-blob reads the color from background-image in plain CSS (issue #1144)", () => {
  const blob = (src) =>
    scanSource(src, "hero.css", { kind: "web" }).filter((f) => f.rule === "decorative-blob").map((f) => `${f.rule}:${f.line}`);
  const rule = (bg) => `.blob { position: absolute; border-radius: 50%; filter: blur(80px); ${bg} }\n`;
  assert.deepStrictEqual(blob(rule("background-image: radial-gradient(circle, #8b5cf6, transparent 70%);")), ["decorative-blob:1"]);
  assert.deepStrictEqual(blob(rule("background-image: linear-gradient(135deg, #22d3ee, #34d399);")), ["decorative-blob:1"]);
  assert.deepStrictEqual(blob(rule("background: radial-gradient(circle, #8b5cf6, transparent 70%);")), ["decorative-blob:1"]);
  assert.deepStrictEqual(blob(rule("background-color: #e5e7eb; background-image: radial-gradient(#8b5cf6, transparent);")), ["decorative-blob:1"]);
  // Gray gradients and a backdrop blur stay quiet.
  assert.deepStrictEqual(blob(rule("background-image: linear-gradient(#e5e7eb, #d1d5db);")), []);
  assert.deepStrictEqual(
    blob(`.blob { position: absolute; border-radius: 50%; backdrop-filter: blur(80px); background-image: radial-gradient(#8b5cf6, transparent); }\n`),
    [],
  );
});

test("welcome-back reads a name that is not ASCII after the comma", () => {
  const lines = (src) => scanSource(src, "Home.tsx").filter((f) => f.rule === "welcome-back").map((f) => f.line);

  // A greeting is a greeting whatever the user is called: an accented, a
  // decomposed, a Greek, a Cyrillic or a CJK name counts the same as "Sarah".
  for (const src of [
    "<h1>Welcome back, José</h1>\n",
    "<h1>Welcome back, Renée!</h1>\n",
    "<h1>Hi, Müller</h1>\n",
    "<h1>Good morning, Ólafur</h1>\n",
    "<h1>Welcome back, Jose\u0301</h1>\n",
    "<h1>Hello, Ελένη</h1>\n",
    "<h1>Welcome back, Ольга</h1>\n",
    "<h1>Welcome back, 田中</h1>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [1], src);
  }

  // Prose after the comma is still not a name.
  for (const src of [
    "<h1>Welcome back, we have updated the team page.</h1>\n",
    "<p>Welcome back to the team page</p>\n",
    "<h1>Sushi, Sam</h1>\n",
    "<h1>Welcome, everyone!</h1>\n",
    "<h1>Hi there</h1>\n",
  ]) {
    assert.deepStrictEqual(lines(src), [], src);
  }
});

test("welcome-back reads a concatenated name followed by punctuation (#1259)", () => {
  const rulesFor = (src) => scanSource(src, "a.js", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('const t = "Hello, " + name;\n'), ["welcome-back"]);
  assert.deepStrictEqual(rulesFor('const t = "Hello, " + name + "!";\n'), ["welcome-back"]);
  // A sentence after the name is prose, not a greeting with punctuation (#1259 review).
  assert.deepStrictEqual(rulesFor('const t = "Welcome back, " + name + " to the team page.";\n'), []);
});

test("welcome-back reads the Spanish, Italian and French greetings", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<p>Hola, Ana</p>\n"), ["welcome-back"]);
  assert.deepStrictEqual(rulesFor("<p>Ciao, Ana</p>\n"), ["welcome-back"]);
  assert.deepStrictEqual(rulesFor("<p>Salut, Ana</p>\n"), ["welcome-back"]);
  // A greeting aimed at nothing still stays quiet.
  assert.deepStrictEqual(rulesFor("<p>Hola, mundo</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Salut, ça va?</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Ciao, come stai?</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Ciao, ragazzi!</p>\n"), []);
});

test("welcome-back reads the Spanish greeting (#1259)", () => {
  const rulesFor = (src) => scanSource(src, "A.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<p>Bienvenido de nuevo, {name}</p>\n"), ["welcome-back"]);
  assert.deepStrictEqual(rulesFor("<p>Bienvenido, Ana</p>\n"), ["welcome-back"]);
  assert.deepStrictEqual(rulesFor("<p>Bienvenido a casa, Ana</p>\n"), ["welcome-back"]);
  // Spanish prose after the comma, a verb and a non-person addressee stay quiet.
  assert.deepStrictEqual(rulesFor("<p>Bienvenido, inicia sesión.</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Bienvenido, soy Ana</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Bienvenido, mundo</p>\n"), []);
  // The non-person word is compared without its accents (#1259 review).
  assert.deepStrictEqual(rulesFor("<p>Bienvenido, Mund\u00f3</p>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>Hello, World\u0301</p>\n"), []);
  // A Spanish name with an accent still reports.
  assert.deepStrictEqual(rulesFor("<p>Bienvenido, Jos\u00e9</p>\n"), ["welcome-back"]);
});

test("welcome-back flags a name printed by an ERB or EJS output tag", () => {
  const lines = (src, file) => scanSource(src, file).filter((f) => f.rule === "welcome-back").map((f) => f.line);
  assert.deepStrictEqual(lines("<h1>Hello, <%= @user.name %></h1>\n<h1>Welcome back, <%= name %>!</h1>\n", "a.html.erb"), [1, 2]);
  assert.deepStrictEqual(lines("<h1>Hi, <%- user.name %></h1>\n", "a.ejs"), [1]);
  assert.deepStrictEqual(lines("<p>Hello, <%- if admin %><% end %></p>\n", "a.html.erb"), []);
  // A control tag prints nothing, and prose after the tag is not a greeting.
  assert.deepStrictEqual(lines("<p>Hello, <% if admin %>x<% end %></p>\n<p>Hello, <%= name %> and team are listed below.</p>\n", "a.html.erb"), []);
});

test("Android tools: preview text stays quiet for every text rule (issue #1041)", () => {
  const rulesFor = (src) => scanSource(src, "fragment_profile.xml", { kind: "mobile" }).map((f) => f.rule);
  const layout = [
    '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"',
    '    xmlns:tools="http://schemas.android.com/tools">',
    '    <TextView android:text="@string/welcome_back" tools:text="Welcome back, John Doe" />',
    '    <ImageView android:src="@drawable/ic_real" tools:src="@drawable/ic_sparkles" />',
    "</LinearLayout>",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(layout + "\n"), []);
  // A tools-only value is preview text too.
  assert.deepStrictEqual(rulesFor('<TextView xmlns:android="http://schemas.android.com/apk/res/android" tools:text="Welcome back" />\n'), []);
  // The same values in android: are the real UI and still report.
  assert.deepStrictEqual(rulesFor('<TextView xmlns:android="http://schemas.android.com/apk/res/android" android:text="Welcome back, John Doe" />\n'), ["welcome-back", "placeholder-content"]);
});

test("invented-stat reads android:text in Android layout XML, not preview text or strings (issue #586)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "invented-stat").map((f) => f.line);
  const layout = `<LinearLayout>
    <TextView android:text="98%" />
    <TextView android:text="12k+" />
    <TextView
        android:id="@+id/stat"
        android:text='+24%' />
    <TextView android:text="1.2M" />
</LinearLayout>
`;
  assert.deepStrictEqual(lines(layout, "res/layout/fragment_stats.xml"), [2, 3, 6, 7]);
  // Preview-only text, string references, prose, sizes and string resources stay quiet.
  assert.deepStrictEqual(lines('<TextView tools:text="98%" />\n', "res/layout/a.xml"), []);
  assert.deepStrictEqual(lines('<TextView android:text="@string/uptime" />\n', "res/layout/a.xml"), []);
  assert.deepStrictEqual(lines('<TextView android:text="Save 20% today" />\n', "res/layout/a.xml"), []);
  assert.deepStrictEqual(lines('<TextView android:layout_width="100dp" />\n', "res/layout/a.xml"), []);
  assert.deepStrictEqual(lines('<resources>\n    <string name="uptime">98%</string>\n</resources>\n', "res/values/strings.xml"), []);
});

test("unvirtualized-list catches a list mapped inside BottomSheetScrollView (issue #1088)", () => {
  const lines = (src) => scanSource(src, "Picker.tsx", { kind: "mobile" }).filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const rows = "{items.map((item) => <Row key={item.id} item={item} />)}";
  const imp = 'import { BottomSheetScrollView } from "@gorhom/bottom-sheet";\n\n';
  assert.deepStrictEqual(lines(`${imp}export const Picker = ({ items }) => (\n  <BottomSheetScrollView>\n    ${rows}\n  </BottomSheetScrollView>\n);\n`), [4]);
  assert.deepStrictEqual(lines(`${imp}<BottomSheetScrollView\n  contentContainerStyle={styles.body}\n>\n  ${rows}\n</BottomSheetScrollView>\n`), [3]);
  // Nested, the open and close tags pair up like two ScrollViews do.
  assert.deepStrictEqual(lines(`<BottomSheetScrollView>\n  <ScrollView horizontal>${rows}</ScrollView>\n</BottomSheetScrollView>\n`), []);
  // A horizontal sheet scroller, the virtualized BottomSheetFlatList and a sheet without a mapped list stay quiet.
  assert.deepStrictEqual(lines(`${imp}<BottomSheetScrollView horizontal>${rows}</BottomSheetScrollView>\n`), []);
  assert.deepStrictEqual(lines('import { BottomSheetFlatList } from "@gorhom/bottom-sheet";\n\nexport const Picker = ({ items }) => (\n  <BottomSheetFlatList data={items} renderItem={({ item }) => <Row item={item} />} />\n);\n'), []);
  assert.deepStrictEqual(lines(`${imp}<BottomSheetScrollView>\n  <Header />\n  <Footer />\n</BottomSheetScrollView>\n`), []);
  // The plain ScrollView case still reports.
  assert.deepStrictEqual(lines(`<ScrollView>\n  ${rows}\n</ScrollView>\n`), [1]);
});

test("unvirtualized-list catches a list mapped inside KeyboardAwareScrollView (issue #620)", () => {
  const lines = (src) => scanSource(src, "List.tsx", { kind: "mobile" }).filter((f) => f.rule === "unvirtualized-list").map((f) => f.line);
  const rows = "{items.map((i) => <Row key={i.id} />)}";
  // Both packages export this name, and it is a plain ScrollView underneath.
  for (const pkg of ["react-native-keyboard-aware-scroll-view", "react-native-keyboard-controller"]) {
    const src = `import { KeyboardAwareScrollView } from "${pkg}";\n<KeyboardAwareScrollView>${rows}</KeyboardAwareScrollView>\n`;
    assert.deepStrictEqual(lines(src), [2]);
  }
  assert.deepStrictEqual(lines(`<KeyboardAwareScrollView\n  contentContainerStyle={styles.form}\n>\n  ${rows}\n</KeyboardAwareScrollView>\n`), [1]);
  // Nested either way round, the open and close tags pair up like two ScrollViews do.
  const nested = (outer, inner) => `<${outer}>\n  <${inner}>\n    ${rows}\n  </${inner}>\n</${outer}>\n`;
  assert.deepStrictEqual(lines(nested("ScrollView", "KeyboardAwareScrollView")), lines(nested("ScrollView", "ScrollView")));
  assert.deepStrictEqual(lines(nested("KeyboardAwareScrollView", "ScrollView")), lines(nested("ScrollView", "ScrollView")));
  assert.deepStrictEqual(lines(`<KeyboardAwareScrollView>\n  <ScrollView horizontal>${rows}</ScrollView>\n</KeyboardAwareScrollView>\n`), []);
  assert.deepStrictEqual(lines(`<ScrollView>\n  <KeyboardAwareScrollView horizontal>${rows}</KeyboardAwareScrollView>\n</ScrollView>\n`), []);
  // A horizontal scroller and the already virtualized KeyboardAwareFlatList stay quiet.
  assert.deepStrictEqual(lines(`<KeyboardAwareScrollView horizontal>${rows}</KeyboardAwareScrollView>\n`), []);
  assert.deepStrictEqual(lines(`<KeyboardAwareFlatList data={items} renderItem={({ item }) => <Row item={item} />} />\n`), []);
});

test("unvirtualized-list skips a .map joined into one string (issue #729)", () => {
  const count = (src, file) => scanSource(src, file).filter((f) => f.rule === "unvirtualized-list").length;

  assert.strictEqual(count('<ScrollView>\n  <Text>{post.tags.map((t) => "#" + t).join(" ")}</Text>\n</ScrollView>\n', "Post.tsx"), 0);
  assert.strictEqual(count('SingleChildScrollView(child: Column(children: [Text(post.tags.map((t) => "#$t").join(" "))]))\n', "post.dart"), 0);

  assert.strictEqual(count('<ScrollView>{items.map((i) => <Row key={i.id} item={i} />)}</ScrollView>\n', "List.tsx"), 1);
  assert.strictEqual(count('SingleChildScrollView(child: Column(children: items.map((i) => ItemRow(i)).toList()))\n', "list.dart"), 1);
  assert.strictEqual(count('<ScrollView>\n  <Text>{tags.map((t) => t).join(" ")}</Text>\n  {items.map((i) => <Row key={i.id} />)}\n</ScrollView>\n', "Mix.tsx"), 1);
  assert.strictEqual(count('<ScrollView>{items.map((i) => <Row key={i.id} label={i.tags.filter((t) => !/\\)/.test(t)).join(", ")} />)}</ScrollView>\n', "Regex.tsx"), 1);
});

test("focus-removed flags outline: none inside a :focus-visible rule (issue #618)", () => {
  const lines = (src, file = "a.css") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Flagged: removing the outline directly in a :focus-visible rule with no replacement.
  assert.deepStrictEqual(lines("button:focus-visible { outline: none; }\n"), [1]);
  assert.deepStrictEqual(lines("*:focus-visible { outline: none; }\n"), [1]);
  assert.deepStrictEqual(lines(".btn:focus-visible { outline: 0; }\n"), [1]);
  // A :focus-visible rule that only removes the outline must not enter visibleFor and hide another removal.
  assert.deepStrictEqual(lines(".btn:focus-visible { outline: none; }\n.btn:focus { outline: none; }\n"), [1, 2]);
  assert.deepStrictEqual(lines("*:focus-visible { outline: none; }\n.card:focus { outline: none; }\n"), [1, 2]);
  // A compound negation like :not(.disabled:focus-visible) still matches keyboard-focused enabled buttons.
  assert.deepStrictEqual(lines(".btn:focus:not(.disabled:focus-visible) { outline: none; }\n"), [1]);
  // Quiet: :not(:focus-visible), a ring in the same rule, longhand restoration, or a separate :focus-visible rule that draws an outline.
  assert.deepStrictEqual(lines(".btn:focus:not(:focus-visible) { outline: none; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus-visible { outline: none; box-shadow: 0 0 0 2px blue; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus-visible { outline: none; outline-style: solid; outline-width: 2px; outline-color: blue; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus-visible { outline: none; }\n.btn:focus-visible { outline: 2px solid; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus { outline: 0; outline-style: solid; }\n"), [1]);
  assert.deepStrictEqual(lines(".btn:focus { outline-width: 0; outline-style: solid; }\n"), [1]);
  assert.deepStrictEqual(lines(".btn:focus { outline: 0; outline-style: solid; outline-width: 2px; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus-visible { outline: none; outline-style: solid; outline-color: transparent; outline-color: blue; }\n"), []);
  assert.deepStrictEqual(lines(".btn:focus-visible { outline: none; outline-style: solid; outline-color: blue; outline-color: transparent; }\n"), [1]);
});

test("tracked-caps-label reads quoted attribute values in table header selectors (issue #626)", () => {
  const lines = (selector) =>
    scanSource(`${selector} {\n  text-transform: uppercase;\n  letter-spacing: 0.1em;\n}\n`, "a.css")
      .filter((f) => f.rule === "tracked-caps-label")
      .map((f) => f.line);
  for (const q of ['"', "'"]) {
    // A `)` or `]` inside quotes does not end the group, so the quoted thead or th is not the selector's.
    assert.deepStrictEqual(lines(`.eyebrow:not([data-x=${q}) thead${q}])`), [2], q);
    assert.deepStrictEqual(lines(`.eyebrow[title=${q}a] th${q}]`), [2], q);
  }
  // A space inside quotes does not split the compound selector: this one is still a th.
  assert.deepStrictEqual(lines('th[title="a] b"]'), []);
});

test("invented-stat matches figures with a currency sign (issue #641)", () => {
  const hits = (code, file, opts = { kind: "web" }) =>
    scanSource(code, file, opts)
      .filter((f) => f.rule === "invented-stat")
      .map((f) => f.line);
  assert.deepStrictEqual(hits("<p>$2.5M</p>\n", "Stats.tsx"), [1]);
  assert.deepStrictEqual(hits('const stats = [{ value: "$10K+", label: "Paid out" }];\n', "stats.ts"), [1]);
  assert.deepStrictEqual(hits('const stats = [{ stat: "£500K" }];\n', "stats.ts"), [1]);
  assert.deepStrictEqual(hits('Text("€1.2M")\n', "Stats.swift"), [1]);
  assert.deepStrictEqual(hits('Text("\\$2.5M")\n', "Stats.kt", { kind: "kotlin" }), [1]);
  assert.deepStrictEqual(hits("Text('\\$1.2M')\n", "Stats.dart"), [1]);
  // Near misses stay quiet
  assert.deepStrictEqual(hits("<p>$49</p>\n", "Price.tsx"), []);
  assert.deepStrictEqual(hits("<p>$9.99</p>\n", "Price.tsx"), []);
  assert.deepStrictEqual(hits('const x = { value: "$49" };\n', "price.ts"), []);
  assert.deepStrictEqual(hits("<span>Save $10K</span>\n", "Banner.tsx"), []);
});

test("invented-stat leaves a hidden SwiftUI Text that only reserves width alone", () => {
  const lines = (src) => scanSource(src, "PollView.swift", { kind: "mobile" }).filter((f) => f.rule === "invented-stat").map((f) => f.line);
  assert.deepStrictEqual(lines('Text("100%").hidden().overlay(alignment: .trailing) {\n  Text(percent)\n}\n'), []);
  assert.deepStrictEqual(lines('Text("99.9%")\n  .hidden()\n'), []);
  assert.deepStrictEqual(lines('Text("100%")' + " ".repeat(120) + '.hidden ()\n'), []);
  // a shown stat next to it, or a modifier that only sounds alike, still reports
  assert.deepStrictEqual(lines('Text("100%").hidden()\nText("98%")\n'), [2]);
  assert.deepStrictEqual(lines('Text("98%").hiddenIfEmpty()\n'), [1]);
  const js = scanSource('keep(label.text = "98%").hidden();\n', "a.ts", { kind: "web" }).filter((f) => f.rule === "invented-stat");
  assert.strictEqual(js.length, 1);
});

test("invented-stat reads a statistic set on a label's text, like a UIKit stat tile", () => {
  const lines = (src, file = "StatsViewController.swift", opts = { kind: "mobile" }) =>
    scanSource(src, file, opts).filter((f) => f.rule === "invented-stat").map((f) => f.line);
  // A UIKit screen has no Text("...") and no markup, so its stat tiles are label text.
  const screen = [
    "import UIKit",
    "",
    "final class StatsViewController: UIViewController {",
    "    private let usersLabel = UILabel()",
    "    private let uptimeLabel = UILabel()",
    "",
    "    override func viewDidLoad() {",
    "        super.viewDidLoad()",
    '        usersLabel.text = "12K"',
    '        uptimeLabel.text = "99.9%"',
    "    }",
    "}",
    "",
  ].join("\n");
  assert.deepStrictEqual(lines(screen), [9, 10]);
  // Optional chaining and a View-based Android label read the same way.
  assert.deepStrictEqual(lines('usersLabel?.text = "12K"\n'), [1]);
  assert.deepStrictEqual(lines('binding.statValue.text = "12k+"\n', "StatsFragment.kt"), [1]);
  // Near misses stay quiet: no figure, a value from data, prose around the figure, and other text properties.
  assert.deepStrictEqual(lines('titleLabel.text = "Users"\n'), []);
  assert.deepStrictEqual(lines('countLabel.text = "\\(users.count) users"\n'), []);
  assert.deepStrictEqual(lines('offerLabel.text = "50% off"\n'), []);
  assert.deepStrictEqual(lines('statLabel.text = "98"\n'), []);
  assert.deepStrictEqual(lines('statLabel.textColor = UIColor.red\n'), []);
  assert.deepStrictEqual(lines('statLabel.textAlignment = .center\n'), []);
  // A ratio in a tile is the same stat.
  assert.deepStrictEqual(scanSource("<span>1 in 3</span>\n", "a.tsx", { kind: "web" }).map((f) => f.rule), ["invented-stat"]);
  assert.deepStrictEqual(scanSource("<span>3 of 5</span>\n", "a.tsx", { kind: "web" }).map((f) => f.rule), []);
  assert.deepStrictEqual(scanSource("<p>1 in 3 teams report</p>\n", "a.tsx", { kind: "web" }).map((f) => f.rule), []);
});

test("invented-stat reads a statistic passed as a JSX prop on a stat component (issue #1190)", () => {
  const lines = (src) => scanSource(src, "Dashboard.tsx", { kind: "web" }).filter((f) => f.rule === "invented-stat").map((f) => f.line);
  // The issue's repro.
  assert.deepStrictEqual(lines('<StatCard value="12K" label="Active users" />\n'), [1]);
  assert.deepStrictEqual(lines('<Stat value="98%" label="Uptime" />\n'), [1]);
  assert.deepStrictEqual(lines('<Metric value="$2.5M" label="Revenue" />\n'), [1]);
  // Other stat names and keys, a string in braces, and a prop on a later line.
  assert.deepStrictEqual(lines("<StatsItem count='10K+' />\n"), [1]);
  assert.deepStrictEqual(lines('<KpiTile total={"1.2B"} />\n'), [1]);
  assert.deepStrictEqual(lines('<ui.Counter\n  label="Teams"\n  number="500+"\n/>\n'), [3]);
  // Not a stat component, or not a static figure: quiet.
  assert.deepStrictEqual(lines('<Progress value="40%" />\n'), []);
  assert.deepStrictEqual(lines('<input value="50%" />\n'), []);
  assert.deepStrictEqual(lines('<StatusBadge value="98%" />\n'), []);
  assert.deepStrictEqual(lines('<StatCard value={stats.users} label="Active users" />\n'), []);
  assert.deepStrictEqual(lines('<StatCard value="Users" />\n'), []);
  // Text inside another prop's expression is not a prop of the tag.
  assert.deepStrictEqual(lines('<StatCard title={`value="12K"`} value={stats.users} />\n'), []);
  // The data literal still reports once, not twice.
  assert.deepStrictEqual(lines('const stats = [{ value: "12K", label: "Active users" }];\n'), [1]);
  assert.deepStrictEqual(lines('const stats = [{ "value": "12K" },\n  { \'stat\': `98%` }];\n'), [1, 2]);
});

test("invented-stat counts billions written with B, like 1.2B and $4.5B (issue #825)", () => {
  const hits = (code, file = "Stats.tsx") =>
    scanSource(code, file, { kind: "web" })
      .filter((f) => f.rule === "invented-stat")
      .map((f) => f.line);
  const src = [
    "export const Stats = () => (",
    "  <dl>",
    "    <dt>Requests served</dt><dd>1.2B</dd>",
    "    <dt>Payments processed</dt><dd>$4.5B</dd>",
    "    <dt>Events a day</dt><dd>10B+</dd>",
    "    <dt>Users</dt><dd>10M+</dd>",
    "  </dl>",
    ");",
    "export const stats = [",
    '  { label: "Rows indexed", value: "2B+" },',
    '  { label: "Teams", value: "50K+" },',
    "];",
    "",
  ].join("\n");
  assert.deepStrictEqual(hits(src), [3, 4, 5, 6, 10, 11]);
  // Near misses stay quiet: an apartment number and B2B are not billions.
  assert.deepStrictEqual(hits("<p>Apt 4B</p>\n"), []);
  assert.deepStrictEqual(hits("<p>B2B</p>\n"), []);
  assert.deepStrictEqual(hits('const x = { value: "B2B" };\n', "x.ts"), []);
});

test("invented-stat matches a falling delta written with a minus (issue #826)", () => {
  const hits = (code, file, opts = { kind: "web" }) =>
    scanSource(code, file, opts)
      .filter((f) => f.rule === "invented-stat")
      .map((f) => f.line);
  assert.deepStrictEqual(hits("<dd>-3.2%</dd>\n", "Kpis.tsx"), [1]);
  // U+2212, the minus sign
  assert.deepStrictEqual(hits("<dd>−0.8%</dd>\n", "Kpis.tsx"), [1]);
  assert.deepStrictEqual(hits('const kpis = [{ label: "Bounce", value: "-6%" }];\n', "kpis.ts"), [1]);
  assert.deepStrictEqual(hits('Text("-12%")\n', "Kpis.swift"), [1]);
  assert.deepStrictEqual(hits('<TextView android:text="-4%" />\n', "res/layout/kpis.xml", { kind: "mobile" }), [1]);
  // Near misses stay quiet
  assert.deepStrictEqual(hits("<dd>5-10%</dd>\n", "Kpis.tsx"), []);
  assert.deepStrictEqual(hits('const kpis = [{ value: "5-10%" }];\n', "kpis.ts"), []);
  assert.deepStrictEqual(hits("<td>-</td>\n", "Kpis.tsx"), []);
  assert.deepStrictEqual(hits('const kpis = [{ value: "-" }];\n', "kpis.ts"), []);
});

test("clickable-div leaves Alpine's @click.outside and @click.away alone (issue #637)", () => {
  const clickLines = (src, file = "menu.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "clickable-div").map((f) => f.line);

  const menu = [
    '<div x-data="{ open: false }">',
    '  <button @click="open = !open">Account</button>',
    '  <div x-show="open" @click.outside="open = false">Settings</div>',
    '  <div x-show="open" x-on:click.outside="open = false">Settings</div>',
    '  <div x-show="open" @click.away="open = false">Settings</div>',
    '  <div x-show="open" x-on:click.away="open = false">Settings</div>',
    '  <div x-show="open" @click.outside.window="open = false">Settings</div>',
    "</div>",
    "",
  ].join("\n");
  assert.deepStrictEqual(clickLines(menu), []);

  // A plain click handler next to `.outside` is still a click on the element.
  assert.deepStrictEqual(clickLines('<div @click.outside="open = false" @click="pick()">Settings</div>\n'), [1]);
  assert.deepStrictEqual(clickLines('<div @click="pick()" x-on:click.away="open = false">Settings</div>\n'), [1]);
  // Other modifiers keep the click on the element itself.
  for (const attr of ['@click.self="open = false"', '@click.prevent="pick()"', 'x-on:click.stop="pick()"', '@click="pick()"', '@click.outsider="pick()"']) {
    assert.deepStrictEqual(clickLines(`<div class="overlay" ${attr}>Settings</div>\n`), [1], attr);
  }
});

test("back-gesture reads Ionic Angular's routerOutlet.swipeGesture = false (issue #1140)", () => {
  const lines = (src, file = "checkout.page.ts") => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "back-gesture").map((f) => f.line);
  // The issue's repro: @ViewChild and constructor injection.
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  @ViewChild(IonRouterOutlet) routerOutlet: IonRouterOutlet;\n  ionViewDidEnter() { this.routerOutlet.swipeGesture = false; }\n}\n"), [3]);
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  constructor(private routerOutlet: IonRouterOutlet) {}\n  ionViewDidEnter() { this.routerOutlet.swipeGesture = false; }\n}\n"), [3]);
  assert.deepStrictEqual(lines("export class WizardPage {\n  constructor(private nav: IonNav) {}\n  ngOnInit() {\n    this.nav.swipeGesture = false;\n  }\n}\n"), [4]);
  // Turning it back on, a variable, a comparison, or a file with no Ionic outlet or nav stays quiet.
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  constructor(private routerOutlet: IonRouterOutlet) {}\n  ionViewWillLeave() { this.routerOutlet.swipeGesture = true; }\n}\n"), []);
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  constructor(private routerOutlet: IonRouterOutlet) {}\n  ionViewDidEnter() { this.routerOutlet.swipeGesture = canSwipe; }\n}\n"), []);
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  constructor(private routerOutlet: IonRouterOutlet) {}\n  check() { return this.routerOutlet.swipeGesture === false; }\n}\n"), []);
  assert.deepStrictEqual(lines("export class Gallery {\n  ngOnInit() { this.carousel.swipeGesture = false; }\n}\n", "gallery.component.ts"), []);
  // Only the Ionic receiver counts, only a whole false, and not text inside a string.
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  constructor(private routerOutlet: IonRouterOutlet) {}\n  ionViewDidEnter() { this.carousel.swipeGesture = false; }\n}\n"), []);
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  constructor(private routerOutlet: IonRouterOutlet) {}\n  ionViewDidEnter() { this.routerOutlet.swipeGesture = false || true; }\n}\n"), []);
  assert.deepStrictEqual(lines('export class CheckoutPage {\n  constructor(private routerOutlet: IonRouterOutlet) {}\n  example = "this.routerOutlet.swipeGesture = false;";\n}\n'), []);
  assert.deepStrictEqual(lines("export class CheckoutPage {\n  private outlet = inject(IonRouterOutlet);\n  ionViewDidEnter() { this.outlet.swipeGesture = false }\n}\n"), [3]);
});

test("back-gesture reads a long run of letters in linear time (issue #1140 follow-up)", () => {
  const start = Date.now();
  scanSource(`<p data-hash="${"a".repeat(200000)}">x</p>\n`, "index.html", { kind: "web" });
  assert.ok(Date.now() - start < 2000);
});

test("back-gesture reports Ionic's swipeBackEnabled: false and swipeGesture false (issue #639)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "mobile" })
    .filter((f) => f.rule === "back-gesture").map((f) => f.line);
  assert.deepStrictEqual(lines([
    "setupIonicReact({ swipeBackEnabled: false });",
    "setupIonicReact({ swipeBackEnabled: true });",
    "<IonRouterOutlet swipeGesture={false}>",
    "<IonRouterOutlet swipeGesture={true}>",
    "<IonRouterOutlet swipeGesture={canSwipe}>",
  ].join("\n"), "App.tsx"), [1, 3]);
  assert.deepStrictEqual(lines("app.use(IonicVue, { swipeBackEnabled: false });\n", "main.ts"), [1]);
  assert.deepStrictEqual(lines("IonicModule.forRoot({ swipeBackEnabled: false })\n", "app.module.js"), [1]);
  assert.deepStrictEqual(lines('<script setup>\napp.use(IonicVue, { "swipeBackEnabled": false });\n</script>\n', "App.vue"), [2]);
  assert.deepStrictEqual(lines([
    "<ion-app>",
    '  <ion-router-outlet [swipeGesture]="false"></ion-router-outlet>',
    '  <ion-router-outlet [swipeGesture]="canSwipe"></ion-router-outlet>',
    "</ion-app>",
  ].join("\n"), "app.component.html"), [2]);
  assert.deepStrictEqual(lines([
    "<template>",
    '  <ion-router-outlet :swipe-gesture="false" />',
    '  <ion-nav swipe-gesture="false"></ion-nav>',
    '  <ion-router-outlet :swipe-gesture="canSwipe" />',
    "</template>",
  ].join("\n"), "App.vue"), [2, 3]);
  assert.deepStrictEqual(lines('<template>\n  <div :gesture-enabled="false">Home</div>\n</template>\n', "Home.vue"), []);
  assert.deepStrictEqual(lines('<ion-nav swipe-gesture="false"></ion-nav>\n', "index.html"), [1]);
});

test("back-gesture reports React Navigation headerBackVisible: false (issue #742)", () => {
  const lines = (src, file) =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "back-gesture").map((f) => f.line);

  assert.deepStrictEqual(lines('<Stack.Screen name="checkout" options={{ headerBackVisible: false }} />\n', "app/_layout.tsx"), [1]);
  assert.deepStrictEqual(lines('const options = { headerBackVisible : false, title: "Order" };\n', "OrderScreen.ts"), [1]);
  assert.deepStrictEqual(lines('export const screenOptions = { headerBackVisible:false };\n', "OrderScreen.js"), [1]);
  assert.deepStrictEqual(lines('<Stack.Screen options={{ headerBackVisible: false }} />\n', "Layout.jsx"), [1]);
  assert.deepStrictEqual(lines('const options = { "headerBackVisible": false };\n', "OrderScreen.ts"), [1]);
  assert.deepStrictEqual(lines("const options = { 'headerBackVisible': false };\n", "OrderScreen.js"), [1]);
  assert.deepStrictEqual(lines('<Stack.Screen name="checkout" headerBackVisible={false} />\n', "app/_layout.tsx"), [1]);

  assert.deepStrictEqual(lines('<Stack.Screen name="checkout" options={{ headerBackVisible: true }} />\n', "app/_layout.tsx"), []);
  assert.deepStrictEqual(lines('<Stack.Screen name="checkout" options={{ headerBackVisible: canGoBack }} />\n', "app/_layout.tsx"), []);
});

test("back-gesture reports headerLeft: () => null (issue #839)", () => {
  const lines = (src, file) =>
    scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "back-gesture").map((f) => f.line);

  assert.deepStrictEqual(lines('<Stack.Screen name="pay" options={{ headerLeft: () => null }} />\n', "app/(checkout)/_layout.tsx"), [1]);
  assert.deepStrictEqual(lines("navigation.setOptions({ headerLeft : ()=>null });\n", "pay.tsx"), [1]);
  assert.deepStrictEqual(lines('const options = { "headerLeft": () => null };\n', "PayScreen.js"), [1]);

  assert.deepStrictEqual(lines('const options = { headerLeft: () => null || <CloseButton /> };\n', "PayScreen.ts"), []);
  assert.deepStrictEqual(lines('const options = { headerLeft: () => null ?? fallback };\n', "PayScreen.ts"), []);

  assert.deepStrictEqual(lines('<Stack.Screen name="pay" options={{ headerLeft: () => <CloseButton /> }} />\n', "app/(checkout)/_layout.tsx"), []);
  assert.deepStrictEqual(lines('<Stack.Screen name="pay" options={{ headerLeft: (props) => <HeaderBackButton {...props} /> }} />\n', "app/(checkout)/_layout.tsx"), []);
  assert.deepStrictEqual(lines('<Stack.Screen name="pay" options={{ headerLeft: renderLeft }} />\n', "app/(checkout)/_layout.tsx"), []);
});

test("back-gesture reports swipeGesture only on Ionic outlets and navs, also in inline Angular templates (issue #639)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "mobile" })
    .filter((f) => f.rule === "back-gesture").map((f) => f.line);
  assert.deepStrictEqual(lines([
    "@Component({",
    "  selector: 'app-root',",
    '  template: `<ion-app><ion-router-outlet [swipeGesture]="false"></ion-router-outlet></ion-app>`,',
    "})",
    "@Component({",
    '  template: `<custom-carousel [swipeGesture]="false"></custom-carousel>`,',
    "})",
  ].join("\n"), "app.component.ts"), [3]);
  assert.deepStrictEqual(lines([
    "<IonNav swipeGesture={false} root={Home} />",
    "<Carousel swipeGesture={false} />",
    "<IonRouterOutlet",
    '  id="main"',
    "  onIonRouteDidChange={() => track()}",
    "  swipeGesture={false}",
    ">",
    '<IonRouterOutlet title={count > 0 ? "Many" : "One"} swipeGesture={false} />',
    "<IonRouterOutlet animated={a < b} swipeGesture={false} />",
  ].join("\n"), "App.tsx"), [1, 6, 8, 9]);
  assert.deepStrictEqual(lines([
    '<ion-nav-carousel swipe-gesture="false"></ion-nav-carousel>',
    '<ion-nav-link [swipeGesture]="false"></ion-nav-link>',
    '<ion-router-outlet title="a > b" swipe-gesture="false"></ion-router-outlet>',
  ].join("\n"), "index.html"), [3]);
  assert.deepStrictEqual(lines([
    "<template>",
    '  <custom-carousel swipe-gesture="false" />',
    '  <IonRouterOutlet :swipe-gesture="false" />',
    '  <ion-nav swipe-gesture="false"></ion-nav> <p swipe-gesture="false"></p>',
    "</template>",
  ].join("\n"), "Home.vue"), [3, 4]);
});

test("back-gesture reports a React Native hardwareBackPress handler that always returns true (issue #743)", () => {
  const lines = (src) =>
    scanSource(src, "PaymentScreen.tsx", { kind: "mobile" }).filter((f) => f.rule === "back-gesture").map((f) => f.line);

  // The handler swallows Back every time.
  assert.deepStrictEqual(lines('const sub = BackHandler.addEventListener("hardwareBackPress", () => true);\n'), [1]);
  assert.deepStrictEqual(lines("BackHandler.addEventListener('hardwareBackPress', () => true)\n"), [1]);
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", () => { return true; });\n'), [1]);
  assert.deepStrictEqual(lines("BackHandler.addEventListener('hardwareBackPress', () => { return true })\n"), [1]);
  assert.deepStrictEqual(lines('BackHandler.addEventListener(\n  "hardwareBackPress",\n  () => true,\n);\n'), [1]);
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", function () { return true; });\n'), [1]);
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", function onBack() { return true; });\n'), [1]);

  // A real guard, a handler passed by name and a handler that lets Back through stay quiet.
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", () => { if (open) { close(); return true; } return false; });\n'), []);
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", function () { if (open) { close(); return true; } return false; });\n'), []);
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", onBack);\n'), []);
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", () => false);\n'), []);
    // A line break after return returns undefined, not true (automatic semicolon insertion).
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", () => { return\n  true; });\n'), []);
});

test("back-gesture reports an empty Capacitor App.addListener backButton handler (issue #1092)", () => {
  const lines = (src) =>
    scanSource(src, "back.ts", { kind: "mobile" }).filter((f) => f.rule === "back-gesture").map((f) => f.line);
  const imp = 'import { App } from "@capacitor/app";\n\n';

  // The handler turns off the default Back behavior and does nothing.
  assert.deepStrictEqual(lines(imp + 'App.addListener("backButton", () => {});\n'), [3]);
  assert.deepStrictEqual(lines(imp + "App.addListener('backButton', () => {\n});\n"), [3]);
  assert.deepStrictEqual(lines(imp + 'App.addListener("backButton", (event) => {});\n'), [3]);
  assert.deepStrictEqual(lines(imp + 'App.addListener("backButton", ({ canGoBack }) => {\n\n});\n'), [3]);
  assert.deepStrictEqual(lines(imp + 'await App.addListener("backButton", async () => {});\n'), [3]);
  assert.deepStrictEqual(lines(imp + 'App.addListener("backButton", function () {});\n'), [3]);

  // A handler with a body, another event and a comment-only mention stay quiet.
  assert.deepStrictEqual(lines(imp + 'App.addListener("backButton", ({ canGoBack }) => {\n  if (canGoBack) window.history.back();\n  else App.exitApp();\n});\n'), []);
  assert.deepStrictEqual(lines(imp + 'App.addListener("backButton", () => { App.exitApp(); });\n'), []);
  assert.deepStrictEqual(lines(imp + 'App.addListener("appStateChange", () => {});\n'), []);
  assert.deepStrictEqual(lines(imp + '// App.addListener("backButton", () => {});\n'), []);
  // The React Native case still reports.
  assert.deepStrictEqual(lines('BackHandler.addEventListener("hardwareBackPress", () => true);\n'), [1]);
});

test("oops-error skips println, Swift fatalError and its kin, Kotlin error() and Dart log() (issue #640)", () => {
  const lines = (src, file, kind = "mobile") => scanSource(src, file, { kind })
    .filter((f) => f.rule === "oops-error").map((f) => f.line);
  assert.deepStrictEqual(lines([
    "fun load() {",
    '    println("Something went wrong loading the feed")',
    "}",
    'fun cached(): Feed = cache ?: error("Oops, the cache is empty")',
    'Text("Something went wrong")',
    'toast.error("Something went wrong")',
  ].join("\n"), "Feed.kt"), [5, 6]);
  assert.deepStrictEqual(lines([
    'guard let url else { fatalError("Something went wrong building the URL") }',
    'preconditionFailure("Something went wrong")',
    'assertionFailure("Oops, no session")',
    'println("Something went wrong")',
    'Text("Something went wrong")',
  ].join("\n"), "Api.swift"), [5]);
  assert.deepStrictEqual(lines([
    'import "dart:developer";',
    "void load() {",
    '  log("Something went wrong loading the feed");',
    '  developer.log("Oops, the cache is empty");',
    "}",
    'Text("Something went wrong");',
  ].join("\n"), "feed.dart"), [6]);
  assert.deepStrictEqual(lines([
    'const { error } = useToast(); error("Something went wrong");',
    'toast.error("Something went wrong");',
    'log("Something went wrong");',
    'println("Something went wrong");',
  ].join("\n"), "Feed.ts", "web"), [1, 2, 3]);
});

test("welcome-back skips a greeting in Kotlin println and Dart log() (issue #640)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "mobile" })
    .filter((f) => f.rule === "welcome-back").map((f) => f.line);
  assert.deepStrictEqual(lines('println("Welcome back, $name")\nText("Welcome back, $name")\n', "Home.kt"), [2]);
  assert.deepStrictEqual(lines("log('Welcome back, $name');\nText('Welcome back, $name');\n", "home.dart"), [2]);
});

test("welcome-back skips a greeting shown as a sample inside <code> or <pre> (issue #981)", () => {
  const lines = (src, file = "Docs.tsx") => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "welcome-back").map((f) => f.line);
  assert.deepStrictEqual(lines([
    "export function Docs({ user }) {",
    "  return (",
    "    <article>",
    "      <p>The greeting rule reports copy like this:</p>",
    "      <pre><code>{`<h1>Welcome back, {user.name}!</h1>`}</code></pre>",
    "      <code>Welcome back, Sarah!</code>",
    "      <h1>Welcome back, {user.name}!</h1>",
    "    </article>",
    "  );",
    "}",
    "",
  ].join("\n")), [7]);
  // A <pre> block spanning lines and an uppercase tag are samples too.
  assert.deepStrictEqual(lines('<pre class="sample">\n<h1>Welcome back, Sarah!</h1>\n</pre>\n<h1>Welcome back, {name}!</h1>\n'), [4]);
  assert.deepStrictEqual(lines("<CODE>Welcome back, Sarah!</CODE>\n", "docs.html"), []);
  // Still reported: a greeting after a closed </code> on the same line, an
  // element that follows a code block, and tags that only start with "code"
  // or "pre".
  for (const src of [
    "<p><code>npm i</code> Welcome back, {name}!</p>\n",
    "<pre>npm run dev</pre>\n<h1>Welcome back, {name}!</h1>\n",
    "<preview><h1>Welcome back, {name}!</h1></preview>\n",
    "<codeblock-header>Welcome back, {name}!</codeblock-header>\n",
  ]) assert.deepStrictEqual(lines(src).length, 1, src);
});

test("buzzword-copy skips camelCase identifiers and Supercharger (issue #665)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  assert.deepStrictEqual(lines(
    'const superchargedMode = true;\nsuperchargeImage();\nfunction revolutionizeQueue() {}\n<RevolutionizedBadge />\n<Text>Find a Supercharger near you</Text>\n<Text>Superchargers</Text>\n',
    "Settings.tsx",
  ), []);
  assert.deepStrictEqual(lines(
    '<p>Supercharge your workflow.</p>\n<p>Supercharges, supercharged, supercharging.</p>\n<p>Revolutionize, revolutionise, revolutionizes, revolutionized, revolutionizing.</p>\n',
    "Hero.tsx",
  ), [1, 2, 3]);
});

test("buzzword-copy flags blazing fast and lightning-fast (issue #848)", () => {
  const lines = (src, file = "Hero.tsx") => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  assert.deepStrictEqual(lines([
    "export const Hero = () => (",
    "  <section>",
    "    <h1>Blazing fast builds</h1>",
    "    <p>Blazingly fast search for your docs</p>",
    "    <p>Lightning-fast deploys</p>",
    "    <p>Lightning fast checkout</p>",
    "    <p>Builds finish in 1.2s</p>",
    "    <p>Fast checkout</p>",
    "  </section>",
    ");",
  ].join("\n")), [3, 4, 5, 6]);
  // Identifier/class-name carve-outs stay quiet.
  assert.deepStrictEqual(lines('<div className="lightning-fast-banner" />\n'), []);
});

test("buzzword-copy leaves search keywords alone, they are never shown", () => {
  const lines = (src, file = "IconLibrary.tsx") => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "buzzword-copy").map((f) => f.line);
  assert.deepStrictEqual(lines('const icons = {\n  lightning: { component: Icon, keywords: "lightning fast zap" },\n};\n'), []);
  assert.deepStrictEqual(lines("const tags = { keywords: ['sync', 'seamless'] };\n"), []);
  assert.deepStrictEqual(lines('const icon = {\n  keywords: [\n    "zap",\n    "lightning fast",\n  ],\n};\n'), []);
  assert.deepStrictEqual(lines('<Command.Item keywords={["seamless", "sync"]}>Sync</Command.Item>\n'), []);
  assert.deepStrictEqual(lines('<meta name="keywords" content="seamless scheduling, calendar" />\n', "index.html"), []);
  // The description next to it is shown, and a name that only ends in keywords is not the key.
  assert.deepStrictEqual(lines('<meta name="description" content="Seamless scheduling for teams" />\n', "index.html"), [1]);
  assert.deepStrictEqual(lines('const copy = { keywordsTitle: "Seamless search" };\n'), [1]);
  assert.deepStrictEqual(lines('const item = { keywords: "sync", label: "Seamless sync" };\n'), [1]);
});

test("sparkle-icon catches Phosphor Vue PhSparkle and web font ph-sparkle (issue #664)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "sparkle-icon").map((f) => f.line);

  // Vue SFC: component import, PascalCase tag, and global kebab-case tag
  assert.deepStrictEqual(lines([
    "<script setup>",
    'import { PhSparkle } from "@phosphor-icons/vue";',
    "</script>",
    "<template>",
    '  <PhSparkle :size="20" weight="fill" />',
    '  <ph-sparkle :size="20" />',
    "</template>",
  ].join("\n"), "Hero.vue"), [2, 5, 6]);

  // TypeScript file
  assert.deepStrictEqual(lines([
    'import { PhSparkle } from "@phosphor-icons/vue";',
    "const tag = '<ph-sparkle />';",
  ].join("\n"), "icons.ts"), [1, 2]);

  // Web font class with every weight prefix
  assert.deepStrictEqual(lines([
    '<i class="ph ph-sparkle"></i>',
    '<i class="ph-fill ph-sparkle"></i>',
    '<i class="ph-bold ph-sparkle"></i>',
    '<i class="ph-duotone ph-sparkle"></i>',
    '<i class="ph-light ph-sparkle"></i>',
    '<i class="ph-thin ph-sparkle"></i>',
  ].join("\n"), "index.html"), [1, 2, 3, 4, 5, 6]);

  // Near misses stay quiet
  assert.deepStrictEqual(lines([
    'import { PhStar, PhSparkleBanner } from "@phosphor-icons/vue";',
    "<PhStar /><PhSparkleBanner />",
    '<i class="ph ph-sparkle-banner"></i>',
    '<i class="graph-sparkle"></i>',
  ].join("\n"), "Quiet.vue"), []);

  // Existing React Phosphor cases keep reporting
  assert.deepStrictEqual(lines([
    'import { Sparkle } from "@phosphor-icons/react";',
    'import { PiSparkle } from "react-icons/pi";',
    "<Sparkle size={20} />",
    "<PiSparkle />",
  ].join("\n"), "Hero.tsx"), [1, 2, 3, 4]);
});

test("sparkle-icon flags Blade UI Kit's Heroicons and Lucide sparkle components", () => {
  const lines = (src) => scanSource(src, "toolbar.blade.php", { kind: "web" })
    .filter((f) => f.rule === "sparkle-icon").map((f) => f.line);

  assert.deepStrictEqual(lines([
    '<x-heroicon-o-sparkles class="h-4 w-4" />',
    '<x-heroicon-s-sparkles class="h-4 w-4" />',
    '<x-lucide-sparkles class="h-4 w-4" />',
    '<x-lucide-sparkle class="h-4 w-4" />',
  ].join("\n")), [1, 2, 3, 4]);

  // Other Blade icons, and component names that only share the prefix, stay quiet.
  assert.deepStrictEqual(lines([
    '<x-heroicon-o-star class="h-4 w-4" />',
    '<x-lucide-zap class="h-4 w-4" />',
    '<x-heroicon-o-sparkles-chart />',
  ].join("\n")), []);

  // The Material Design Icons font and Font Awesome's wand sparkle are the same icon.
  assert.deepStrictEqual(scanSource('<i class="mdi mdi-sparkles" />\n', "a.html", { kind: "web" }).map((f) => f.rule), ["sparkle-icon"]);
  assert.deepStrictEqual(scanSource('<i class="fa-solid fa-wand-sparkles" />\n', "a.html", { kind: "web" }).map((f) => f.rule), ["sparkle-icon"]);
  assert.deepStrictEqual(scanSource('<i class="fa-solid fa-star" />\n', "a.html", { kind: "web" }).map((f) => f.rule), []);
});

test("sparkle-icon catches Tabler Icons web font class ti-sparkles (issue #834)", () => {
  const lines = (src, file = "index.html") => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "sparkle-icon").map((f) => f.line);

  assert.deepStrictEqual(lines([
    '<button><i class="ti ti-sparkles"></i> Autofill</button>',
    '<i className="ti ti-sparkles text-lg" />',
  ].join("\n"), "index.html"), [1, 2]);

  // Near misses stay quiet.
  assert.deepStrictEqual(lines([
    '<button><i class="ti ti-star"></i></button>',
    '<button class="btn-sparkles">Run</button>',
    '<i class="my-ti-sparkles"></i>',
    '<i class="ti-sparkles-badge"></i>',
  ].join("\n"), "index.html"), []);
  // CSS stylesheets and <style> blocks stay quiet, while JS selectors still report.
  assert.deepStrictEqual(lines('.ti-sparkles::before { content: "\\ec2f"; }\n[class~=ti-sparkles]::before { content: "x"; }\n', "tabler-icons.css"), []);
  assert.deepStrictEqual(lines('<style>.ti-sparkles > span { color: red; }\n.ti-sparkles[data-size="small"]::before {}</style>\n', "index.html"), []);
  assert.deepStrictEqual(lines('document.querySelector(".ti-sparkles");\n', "app.js"), [1]);
  assert.deepStrictEqual(lines('document.querySelector(".ti-sparkles, .ti-star");\n', "app.js"), [1]);
});

test("sparkle-icon reads a Lucide SVG copied with its lucide-sparkles class", () => {
  const lines = (src, file = "index.html") => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "sparkle-icon").map((f) => f.line);
  const svg = (name, attr = "class") => `<svg viewBox="0 0 24 24" stroke="currentColor" ${attr}="lucide lucide-${name}"><path d="M1 1"/></svg>`;

  assert.deepStrictEqual(lines([svg("sparkles"), svg("wand-sparkles"), svg("sparkles", "className")].join("\n")), [1, 2, 3]);
  assert.deepStrictEqual(lines([svg("zap"), svg("sparkles-x"), '<i class="my-lucide-sparkles"></i>'].join("\n")), []);
  assert.deepStrictEqual(lines(".lucide-sparkles { color: red; }\n", "icons.css"), []);
  assert.deepStrictEqual(lines("<style>.lucide-sparkles { color: red; }</style>\n"), []);
});

test("icon-tile reports a SwiftUI tile drawn as .background(RoundedRectangle(...).fill(...)) (issue #659)", () => {
  const lines = (src) => scanSource(src, "FeatureRow.swift", { kind: "mobile" })
    .filter((f) => f.rule === "icon-tile").map((f) => f.line);
  assert.deepStrictEqual(lines([
    'Image(systemName: "bolt.fill")',
    "    .frame(width: 44, height: 44)",
    "    .background(RoundedRectangle(cornerRadius: 10).fill(Color.blue.opacity(0.12)))",
    'Image(systemName: "bolt.fill")',
    "    .frame(width: 44, height: 44)",
    "    .background(",
    "        RoundedRectangle(cornerRadius: 10)",
    "            .fill(.blue.opacity(0.12))",
    "    )",
    'Image(systemName: "bolt.fill")',
    "    .frame(width: 44, height: 44)",
    "    .background {",
    "        RoundedRectangle(cornerRadius: 10, style: .continuous)",
    "            .fill(Color.blue.opacity(0.12))",
    "    }",
    'Image(systemName: "bolt.fill").frame(width: 56.0, height: 56.0).background(RoundedRectangle(cornerRadius: 10).fill(Color.blue.opacity(0.125)))',
  ].join("\n")), [1, 4, 10, 16]);
  assert.deepStrictEqual(lines([
    'Image(systemName: "bolt.fill").frame(width: 44, height: 44).background(Circle().fill(Color.blue.opacity(0.12)))',
    'Image(systemName: "bolt.fill").frame(width: 44, height: 44).background { Capsule().fill(Color.blue.opacity(0.12)) }',
    'Image(systemName: "bolt.fill").frame(width: 44, height: 44).background(RoundedRectangle(cornerRadius: 10).fill(Color.blue.opacity(0.5)))',
    'Image(systemName: "bolt.fill").frame(width: 56.5, height: 56.5).background(RoundedRectangle(cornerRadius: 10).fill(Color.blue.opacity(0.12)))',
    'Image(systemName: "bolt.fill").frame(width: 80, height: 80).background(RoundedRectangle(cornerRadius: 10).fill(Color.blue.opacity(0.12)))',
    'Image(systemName: "bolt.fill").frame(width: 44, height: 44).background(RoundedRectangle(cornerRadius: 10).stroke(Color.blue.opacity(0.12)))',
    'Image(systemName: "bolt.fill").frame(width: 44, height: 44).background(RoundedRectangle(cornerRadius: 10).fill(Color.blue))',
    'Image(systemName: "bolt.fill").frame(width: 44, height: 44).background(Rectangle().fill(Color.blue.opacity(0.12)))',
  ].join("\n")), []);
});

test("icon-tile reports a SwiftUI tile drawn as a RoundedRectangle beside the icon in a ZStack", () => {
  const lines = (src) => scanSource(src, "FeatureRow.swift", { kind: "mobile" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);
  const stack = (shape, after = "") => `ZStack {\n  RoundedRectangle(cornerRadius: 12)\n${shape}\n  Image(systemName: "bolt")\n}${after}\n`;

  assert.deepStrictEqual(lines(stack("    .fill(Color.blue.opacity(0.1))\n    .frame(width: 48, height: 48)")), [5]);
  assert.deepStrictEqual(lines(stack("    .fill(.quaternary)\n    .frame(width: 44, height: 44)")), [5]);
  assert.deepStrictEqual(lines(stack("    .fill(Color.accentColor)\n    .opacity(0.12)\n    .frame(width: 40, height: 40)")), [6]);
  // the frame on the whole stack, a full-size or solid shape, and an icon nested deeper are not this tile
  assert.deepStrictEqual(lines(stack("    .fill(Color.blue.opacity(0.1))", "\n.frame(width: 48, height: 48)")), []);
  assert.deepStrictEqual(lines(stack("    .fill(Color.blue.opacity(0.1))\n    .frame(width: 300, height: 200)")), []);
  assert.deepStrictEqual(lines(stack("    .fill(Color.blue)\n    .frame(width: 48, height: 48)")), []);
  assert.deepStrictEqual(lines('ZStack {\n  RoundedRectangle(cornerRadius: 12)\n    .fill(.quaternary)\n  VStack { Image(systemName: "bolt").frame(width: 32, height: 32) }\n}\n'), []);
});

const flutterKeyboardCover = (src, kind = "mobile") => scanSource(src, "lib/screens/login_screen.dart", { kind })
  .filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
const flutterScreen = (flag, fields, extra = "") => [
  "Widget build(BuildContext context) {",
  "  return Scaffold(",
  `    resizeToAvoidBottomInset: ${flag},`,
  `    body: Column(children: [${extra}`,
  ...fields.map((f) => `      ${f},`),
  "    ]),",
  "  );",
  "}",
].join("\n") + "\n";

test("keyboard-cover flags resizeToAvoidBottomInset: false next to a TextField (issue #566)", () => {
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextField(decoration: InputDecoration(labelText: 'Email'))", "TextField(obscureText: true)"])), [3]);
  for (const kind of ["mobile", "universal"]) assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextField()"]), kind), [3], kind);
  // Spacing, a value on the next line, and each Scaffold in a file that has two.
  assert.deepStrictEqual(flutterKeyboardCover("Scaffold(resizeToAvoidBottomInset :false, body: TextField());\n"), [1]);
  assert.deepStrictEqual(flutterKeyboardCover("Scaffold(\n  resizeToAvoidBottomInset:\n      false,\n  body: TextField(),\n);\n"), [2]);
  assert.deepStrictEqual(flutterKeyboardCover("Scaffold(resizeToAvoidBottomInset: false, body: TextField());\nScaffold(\n  resizeToAvoidBottomInset: false,\n);\n"), [1, 3]);
});

test("keyboard-cover flags resizeToAvoidBottomInset: false next to a TextFormField (issue #566)", () => {
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextFormField(validator: validateEmail)"])), [3]);
});

test("keyboard-cover flags resizeToAvoidBottomInset: false next to a CupertinoTextField (issue #566)", () => {
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["CupertinoTextField(placeholder: 'Email')"])), [3]);
});

test("keyboard-cover leaves a Flutter screen alone when it handles the keyboard (issue #566)", () => {
  // The flag left on, no text field on the screen, or the screen already pads by the keyboard inset.
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("true", ["TextField()"])), []);
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["Text('Hello')", "ElevatedButton(onPressed: go, child: Text('Go'))"])), []);
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextField()"], "\n      SizedBox(height: MediaQuery.of(context).viewInsets.bottom),")), []);
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextField()"], "\n      SizedBox(height: MediaQuery.viewInsetsOf(context).bottom),")), []);
  // The inset read may be spaced or split across lines, as dart format writes long chains.
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextField()"], "\n      SizedBox(height: MediaQuery.of(context).viewInsets .bottom),")), []);
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextField()"], "\n      SizedBox(height: MediaQuery.of(context)\n          .viewInsets\n          .bottom),")), []);
  // A commented-out flag is not a setting.
  assert.deepStrictEqual(flutterKeyboardCover("// Scaffold(resizeToAvoidBottomInset: false)\nScaffold(body: TextField());\n"), []);
});

test("keyboard-cover reads a Flutter padding that is the whole viewInsets object (issue #1141)", () => {
  const screen = (pad, widget = "Padding") =>
    `Scaffold(\n  resizeToAvoidBottomInset: false,\n  body: ${widget}(\n    padding: ${pad},\n    child: TextField(),\n  ),\n);\n`;
  const lines = (src) => scanSource(src, "login_page.dart", { kind: "mobile" }).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  for (const pad of [
    "MediaQuery.of(context).viewInsets",
    "MediaQuery.of(context)\n        .viewInsets",
    "MediaQuery.of(ctx).viewInsets + const EdgeInsets.all(16)",
    "const EdgeInsets.all(16) + MediaQuery.of(context).viewInsets",
    "EdgeInsets.symmetric(horizontal: 16, vertical: 8) + MediaQuery.of(context).viewInsets",
    "MediaQuery.viewInsetsOf(context)",
    "EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom)",
  ]) assert.deepStrictEqual(lines(screen(pad)), [], pad);
  assert.deepStrictEqual(lines(screen("MediaQuery.of(context).viewInsets", "AnimatedPadding")), []);
  // A fixed padding, or another inset object, does not pad by the keyboard.
  for (const pad of [
    "const EdgeInsets.all(16)",
    "MediaQuery.of(context).padding",
    "MediaQuery.of(context).viewPadding",
    // A member after the object, on the same line or the next, can drop the keyboard's bottom inset.
    "MediaQuery.of(context).viewInsets.copyWith(bottom: 0)",
    "MediaQuery.of(context).viewInsets\n        .copyWith(bottom: 0)",
    "const EdgeInsets.all(16) + MediaQuery.of(context).viewInsets\n        .copyWith(bottom: 0)",
  ]) {
    assert.deepStrictEqual(lines(screen(pad)), [2], pad);
  }
});

test("keyboard-cover stays quiet for a Flutter screen in a web project (issue #566)", () => {
  assert.deepStrictEqual(flutterKeyboardCover(flutterScreen("false", ["TextField()"]), "web"), []);
});

test("keyboard-cover still flags a React Native TextInput the same way (issue #566)", () => {
  const rn = (src, file) => scanSource(src, file, { kind: "mobile" }).filter((f) => f.rule === "keyboard-cover").map((f) => f.line);
  assert.deepStrictEqual(rn('<View>\n  <ScrollView><TextInput placeholder="Email" /></ScrollView>\n</View>\n', "LoginScreen.tsx"), [2]);
  assert.deepStrictEqual(rn('<KeyboardAvoidingView>\n  <TextInput />\n</KeyboardAvoidingView>\n', "LoginScreen.tsx"), []);
  assert.deepStrictEqual(rn("<View><TextInput /></View>\n", "Form.tsx"), []);
});

test("invented-stat skips percentages in <option> and <button> (issue #667)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "invented-stat").map((f) => f.line);
  assert.deepStrictEqual(lines(
    '<select id="zoom">\n  <option value="0.5">50%</option>\n  <option value="1" selected>100%</option>\n  <option value="2">200%</option>\n</select>\n',
    "editor.html",
  ), []);
  assert.deepStrictEqual(lines('<button onClick={() => setZoom(1)}>100%</button>\n<Button>50%</Button>\n<option>1k+</option>\n', "Toolbar.tsx"), []);
  assert.deepStrictEqual(lines('<div className="stat">98%</div>\n<span>10k+</span>\n<p>$2.5M</p>\n<dd>99.9%</dd>\n<button-stat>98%</button-stat>\n<Button.Stat>98%</Button.Stat>\n', "Stats.tsx"), [1, 2, 3, 4, 5, 6]);
});

test("clickable-div reads Livewire's wire:click on a div (issue #781)", () => {
  const rulesFor = (src, file = "resources/views/livewire/plans.blade.php") => scanSource(src, file).map((f) => `${f.rule}:${f.line}`);
  // The issue's repro: the handler on a card and on a row, with a modifier.
  assert.deepStrictEqual(rulesFor('<div class="plan" wire:click="select({{ $plan->id }})">\n  {{ $plan->name }}\n</div>\n'), ["clickable-div:1"]);
  assert.deepStrictEqual(rulesFor('<li wire:click.prevent="open">Open</li>\n'), ["clickable-div:1"]);
  assert.deepStrictEqual(rulesFor('<span wire:click.stop="close">x</span>\n'), ["clickable-div:1"]);
  // A button and an anchor with an href are interactive already.
  assert.deepStrictEqual(rulesFor('<button wire:click="save">Save</button>\n'), []);
  assert.deepStrictEqual(rulesFor('<a href="/plans" wire:click="load">Plans</a>\n'), []);
  // A role and a tab stop make the element reachable, as for the other handlers.
  assert.deepStrictEqual(rulesFor('<div role="button" tabindex="0" wire:click="open">x</div>\n'), []);
  // Other Livewire attributes are not click handlers.
  assert.deepStrictEqual(rulesFor('<div wire:model="name" wire:key="plan-1" wire:loading>x</div>\n'), []);
  // An `href=` written inside another attribute's text does not exempt the anchor.
  assert.deepStrictEqual(rulesFor('<a wire:click="open" title="Use href=/plans">x</a>\n'), ["clickable-div:1"]);
});

test("clickable-div ignores handler names inside quoted attribute values (issue #666)", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "clickable-div").map((f) => f.line);
  assert.deepStrictEqual(lines('<span class="hint" title="Listen for clicks with @click=&quot;save&quot;">?</span>\n', "Docs.vue"), []);
  assert.deepStrictEqual(lines('<td title="Angular: (click)=save()">Event</td>\n', "cheatsheet.html"), []);
  assert.deepStrictEqual(lines('<img src="/demo.png" alt="A div with onclick= and no role" />\n', "Post.tsx"), []);
  assert.deepStrictEqual(lines('<div data-snippet="<button onClick={save}>">\n', "Post.tsx"), []);
  assert.deepStrictEqual(lines('<div title="<span onclick=\'save()\'>"></div>\n', "Post.tsx"), []);
  assert.deepStrictEqual(lines('<div render={<span onClick={save} />} />\n', "Post.tsx"), [1]);
  assert.deepStrictEqual(lines(
    '<div onClick={open}>\n<span @click="open">\n<td (click)="open()">\n<li on:click={open}>\n<span title="@click= example" @click="open">\n',
    "Real.vue",
  ), [1, 2, 3, 4, 5]);
});

test("status-dot leaves the dot inside a radio or menu item indicator alone", () => {
  const flags = (src) => scanSource(src, "radio-group.tsx", { kind: "web" }).filter((f) => f.rule === "status-dot").length;
  for(const src of [
    '<RadioGroupPrimitive.Indicator className="flex size-4"><span className="size-2 rounded-full bg-primary" /></RadioGroupPrimitive.Indicator>\n',
    '<RadioGroup.Indicator className="after:h-2 after:w-2 after:rounded-full after:bg-white" />\n',
    '<Radio.Indicator className="size-[8px] rounded-full bg-white" />\n',
    '<DropdownMenuPrimitive.ItemIndicator>\n  <span className="h-2 w-2 rounded-full bg-current" />\n</DropdownMenuPrimitive.ItemIndicator>\n',
  ]) {
    assert.strictEqual(flags(src), 0, src);
  }

  const dot = '<span className="size-2 rounded-full bg-green-500" />';
  for(const src of [
    dot,
    `<RadioGroup.Indicator />${dot}`,
    `<RadioGroup.Indicator><Check /></RadioGroup.Indicator>${dot}`,
    `<RadioGroup.Item value="a">${dot}</RadioGroup.Item>`,
    `<StatusIndicator>${dot}</StatusIndicator>`,
    `<TimelineItemIndicator>${dot}</TimelineItemIndicator>`,
    `<Stepper.ItemIndicator>${dot}</Stepper.ItemIndicator>`,
  ]) {
    assert.strictEqual(flags(`${src}\n`), 1, src);
  }
});

test("status-dot leaves a switch or slider thumb and a radio indicator rule alone", () => {
  const flags = (src, file = "switch.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "status-dot").length;
  for(const [src, file] of [
    ['<SwitchPrimitive.Thumb className="pointer-events-none block size-3 rounded-full bg-background" />\n'],
    ['<Slider.Thumb className="block size-3 rounded-full bg-white" />\n'],
    ['<SliderPrimitive.Track className="relative grow h-1 w-1 rounded-full bg-input" />\n'],
    [".slider .slider-thumb {\n  @apply block h-3 w-3 cursor-pointer rounded-full bg-gray-700;\n}\n", "globals.css"],
    [".cn-radio-group-indicator-icon {\n  @apply bg-foreground absolute size-2 rounded-full;\n}\n", "style.css"],
  ]) {
    assert.strictEqual(flags(src, file), 0, src);
  }

  for(const [src, file] of [
    ['<Switch.Root><span className="size-2 rounded-full bg-green-500" /></Switch.Root>\n'],
    ['<Slider.Thumb />\n<span className="size-2 rounded-full bg-green-500" />\n'],
    [".status-dot {\n  @apply size-2 rounded-full bg-green-500;\n}\n", "style.css"],
    [".thumbnail-status {\n  @apply size-2 rounded-full bg-green-500;\n}\n", "style.css"],
    [".slider-thumb, .status-dot {\n  @apply size-2 rounded-full bg-green-500;\n}\n", "style.css"],
  ]) {
    assert.strictEqual(flags(src, file), 1, src);
  }
});

test("status-dot ignores Tailwind spinners (animate-spin), which are loading indicators", () => {
  const dots = (src) => scanSource(src, "Spinner.tsx").filter((f) => f.rule === "status-dot").length;
  const spinner = 'export const S = () => <span className="w-3 h-3 border-2 border-t-slate-500 rounded-full animate-spin" />;';
  const arbitrary = 'export const S = () => <span className="w-[10px] h-[10px] rounded-full animate-spin" />;';
  const dot = 'export const D = () => <span className="w-3 h-3 rounded-full bg-green-500" />;';
  assert.strictEqual(dots(spinner), 0);
  assert.strictEqual(dots(arbitrary), 0);
  assert.strictEqual(dots(dot), 1);
  assert.strictEqual(dots('export const B = () => <Box data-boxSize={2} data-borderRadius="full" data-bg="green.500" />;'), 0);
  assert.strictEqual(dots('export const B = () => <Badge data-variant="dot" />;'), 0);
  assert.strictEqual(dots('export const I = () => <Indicator data-size={8} />;'), 0);
  assert.strictEqual(dots('export const D = () => <span className="w-3 h-3 my-rounded-full bg-green-500" />;'), 0);
  assert.strictEqual(dots('export const D = () => <span className="w-3 h-3 rounded-full my-animate-spin bg-green-500" />;'), 1);
});

test("focus-removed reads a long cn() call or tag once and keeps each verdict (issue #738)", () => {
  const lines = (src, file = "Button.tsx") => scanSource(src, file, { kind: "web" })
    .filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // Every string of one call shares its call's verdict, whatever string matched.
  assert.deepStrictEqual(lines('const c = cn(\n"outline-none",\n"focus:outline-none",\n"focus-visible:ring-2");\n'), []);
  assert.deepStrictEqual(lines('const c = cn(\n"outline-none",\n"focus:outline-none",\n"focus:ring-0");\n'), [2, 3]);
  // A second call is judged by its own text, not the first call's kept answer.
  assert.deepStrictEqual(lines('const a = cn("outline-none", "focus:ring-2");\nconst b = cn("outline-none");\n'), [2]);
  assert.deepStrictEqual(lines('const a = cn("outline-none");\nconst b = cn("outline-none", "focus:ring-2");\n'), [1]);
  // The same holds for the strings of one tag, and for the next tag.
  assert.deepStrictEqual(lines('<input\nclassName="outline-none"\ndata-a="focus:outline-none"\ndata-b="focus-visible:ring-2" />\n'), []);
  assert.deepStrictEqual(lines('<input\nclassName="outline-none"\ndata-a="focus:outline-none" />\n<input data-b="focus-visible:ring-2" />\n'), [2, 3]);
  assert.deepStrictEqual(lines('<input className="outline-none focus-visible:ring-2" />\n<input className="outline-none" />\n'), [2]);
  // Outside a call and a closed tag, each string keeps its own nearby window.
  const far = " ".repeat(500);
  assert.deepStrictEqual(lines(`const a = "outline-none";${far}const b = "outline-none";\nconst c = "focus-visible:ring-2";\n`), [1]);
  assert.deepStrictEqual(lines('<button className="focus-visible:outline-none">Go</button>\n'), [1]);
  assert.deepStrictEqual(lines('<button className="focus-visible:outline-hidden">Go</button>\n'), [1]);
  assert.deepStrictEqual(lines('<button className="focus-visible:outline-none focus-visible:ring-2">Go</button>\n'), []);
});

test("tracked-caps-label still flags a class-based TableCell under TableHead (issue #500)", () => {
  const flagged = (code) => scanSource(code, "Table.tsx").filter((f) => f.rule === "tracked-caps-label").length;
  const cell = '<TableCell className="uppercase tracking-wide">Name</TableCell>';
  assert.strictEqual(flagged(`<TableHead>\n  <TableRow>${cell}</TableRow>\n</TableHead>`), 1);
  assert.strictEqual(flagged(`<TableHeader>\n  <TableRow>${cell}</TableRow>\n</TableHeader>`), 0);
});

test("tracked-caps-label catches MUI Typography variant overline (issue #789)", () => {
  const flagged = (code) => scanSource(code, "Hero.tsx").filter((f) => f.rule === "tracked-caps-label").length;
  assert.strictEqual(flagged('<Typography variant="overline" color="text.secondary">New feature</Typography>'), 1);
  assert.strictEqual(flagged("<Typography variant='overline'>New feature</Typography>"), 1);
  assert.strictEqual(flagged('<Typography variant={"overline"}>New feature</Typography>'), 1);
  assert.strictEqual(flagged('<Typography variant="overline" sx={{ textTransform: "none" }}>New feature</Typography>'), 0);
  assert.strictEqual(flagged('<Typography variant="overline" sx={{ letterSpacing: 0 }}>New feature</Typography>'), 0);
  assert.strictEqual(flagged('<Typography variant="overline" sx={{ my_textTransform: "none" }}>New feature</Typography>'), 1);
  assert.strictEqual(flagged('<Typography variant="overline" sx={{ my_letterSpacing: 0 }}>New feature</Typography>'), 1);
  assert.strictEqual(flagged('<Typography data-variant="overline">New feature</Typography>'), 0);
  assert.strictEqual(flagged('<Typography\n  color="text.secondary"\n  variant="overline"\n>\n  New feature\n</Typography>'), 1);
  assert.strictEqual(
    flagged("<TableHead>\n  <TableRow>\n    <TableCell><Typography variant=\"overline\">Name</Typography></TableCell>\n  </TableRow>\n</TableHead>"),
    0,
  );
  for (const variant of ["caption", "subtitle2", "body2"]) {
    assert.strictEqual(flagged(`<Typography variant="${variant}">New feature</Typography>`), 0);
  }
});

test("entrance-everywhere reads Reanimated's entering= prop (issue #754)", () => {
  const entrances = (sections, file = "Screen.tsx") =>
    scanSource(`${sections.join("\n")}\n`, file, { kind: "web" })
      .filter((f) => f.rule === "entrance-everywhere")
      .map((f) => f.line);
  const three = (s) => [s, s, s];

  // Fade, slide and zoom entrances count, with or without modifiers; three report once, at the first.
  for (const s of [
    "<Animated.View entering={FadeIn} style={s.card} />",
    "<Animated.View entering={FadeInDown.delay(100)} style={s.card} />",
    "<Animated.View entering={FadeInUp.duration(300).springify()} style={s.card} />",
    "<Animated.View entering={FadeInLeft} style={s.card} />",
    "<Animated.View entering={ FadeInRight.delay(50) } style={s.card} />",
    "<Animated.View entering={SlideInRight.springify()} style={s.card} />",
    "<Animated.View entering={ZoomIn.duration(200)} style={s.card} />",
    "<Animated.View entering={ZoomInEasyDown} style={s.card} />",
    "<Animated.View entering={Reanimated.FadeInDown} style={s.card} />",
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [1], s);
  }
  // Fewer than three do not report.
  assert.deepStrictEqual(entrances(["<Animated.View entering={FadeIn} />", "<Animated.View entering={FadeIn} />"]), []);
  // exiting= alone, a layout transition, and look-alike names do not count.
  for (const s of [
    "<Animated.View exiting={FadeOut} style={s.card} />",
    "<Animated.View layout={LinearTransition} style={s.card} />",
    "<Animated.View entering={FadeInSomething} style={s.card} />",
    "<Animated.View entering={BounceIn} style={s.card} />",
    "<Animated.View entering={ZoomInfo} style={s.card} />",
    "<Animated.View entering={SlideInfo} style={s.card} />",
  ]) {
    assert.deepStrictEqual(entrances(three(s)), [], s);
  }
  // The same text inside another attribute's value or in page text is not an attribute.
  assert.deepStrictEqual(entrances(three('<View title="entering={FadeIn}" />')), []);
  assert.deepStrictEqual(entrances(three("<Text>entering={FadeIn}</Text>")), []);
  // Inside AnimatePresence-style scopes nothing changes: mixed forms still add up to three.
  assert.deepStrictEqual(
    entrances([
      "<Animated.View entering={FadeIn} />",
      "<motion.div initial={{ opacity: 0, y: 20 }} />",
      "<Animated.View entering={ZoomIn} />",
    ]),
    [1],
  );
});

test("back-gesture catches an empty Compose BackHandler or OnBackPressedCallback (issue #791)", () => {
  const lines = (src) => scanSource(src, "CheckoutScreen.kt", { kind: "mobile" })
    .filter((f) => f.rule === "back-gesture").map((f) => f.line);
  assert.deepStrictEqual(lines("@Composable\nfun CheckoutScreen() {\n    BackHandler {}\n    Column { Text(\"Pay\") }\n}\n"), [3]);
  assert.deepStrictEqual(lines("BackHandler(enabled = true) { }\n"), [1]);
  assert.deepStrictEqual(lines("BackHandler { // swallow\n    /* nothing */\n}\n"), [1]);
  assert.deepStrictEqual(lines("onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {\n    override fun handleOnBackPressed() {}\n})\n"), [2]);
  assert.deepStrictEqual(lines("onBackPressedDispatcher.addCallback(this) { }\n"), [1]);
  assert.deepStrictEqual(lines("BackHandler(enabled = hasChanges) { showDiscardDialog = true }\n"), []);
  assert.deepStrictEqual(lines("BackHandler(enabled = false) {}\n"), []);
  assert.deepStrictEqual(lines("object : OnBackPressedCallback(true) {\n    override fun handleOnBackPressed() { viewModel.onBack() }\n}\n"), []);
  assert.deepStrictEqual(lines("onBackPressedDispatcher.addCallback(this) { viewModel.onBack() }\n"), []);
  assert.deepStrictEqual(lines("override fun onBackPressed() {\n    super.onBackPressed()\n}\n"), [1]);
});

test("back-gesture catches a Flutter PopScope(canPop: false) with no pop callback (issue #838)", () => {
  // Compare on one line so a failure shows "+ actual" and "- expected" in a form the regression gate can match.
  const same = (got, want) => assert.ok(JSON.stringify(got) === JSON.stringify(want), `+ ${JSON.stringify(got)}\n- ${JSON.stringify(want)}`);
  const lines = (src) => scanSource(src, "lib/checkout_page.dart", { kind: "mobile" })
    .filter((f) => f.rule === "back-gesture").map((f) => f.line);
  same(lines("PopScope(canPop: false, child: CheckoutForm())\n"), [1]);
  same(lines("PopScope(\n  canPop: false,\n  child: Scaffold(body: CheckoutForm()),\n)\n"), [1]);
  same(lines("PopScope(\n  canPop: false,\n  onPopInvokedWithResult: (didPop, result) { if (!didPop) confirmDiscard(context); },\n  child: CheckoutForm(),\n)\n"), []);
  same(lines("PopScope(\n  canPop: false,\n  onPopInvoked: (didPop) { if (!didPop) confirmDiscard(context); },\n  child: CheckoutForm(),\n)\n"), []);
  same(lines("PopScope(canPop: true, child: CheckoutForm())\n"), []);
  same(lines("PopScope(canPop: hasChanges, child: CheckoutForm())\n"), []);
  same(lines("PopScope(canPop: false, child: Builder(builder: (c) { return PopScope(onPopInvokedWithResult: (d, r) {}, child: X()); }))\n"), [1]);
  same(lines("WillPopScope(onWillPop: () async => false, child: CheckoutForm())\n"), [1]);
  same(lines("PopScope<void>(canPop: false, child: CheckoutForm())\n"), [1]);
  same(lines("PopScope<Map<String, int>>(canPop: false, child: CheckoutForm())\n"), [1]);
  same(lines("PopScope<void Function()>(canPop: false, child: CheckoutForm())\n"), [1]);
  same(lines("final example = 'PopScope(canPop: false, child: CheckoutForm())';\n"), []);
  same(lines('final example = "PopScope(canPop: false, child: CheckoutForm())";\n'), []);
});

test("back-gesture treats an empty PopScope callback body as no callback (issue #1040)", () => {
  const same = (got, want) => assert.ok(JSON.stringify(got) === JSON.stringify(want), `+ ${JSON.stringify(got)}\n- ${JSON.stringify(want)}`);
  const lines = (src) => scanSource(src, "lib/checkout_page.dart", { kind: "mobile" })
    .filter((f) => f.rule === "back-gesture").map((f) => f.line);
  // (didPop, result) {} does nothing on Back, so the screen blocks the gesture.
  same(lines("PopScope(\n  canPop: false,\n  onPopInvokedWithResult: (didPop, result) {},\n  child: CheckoutForm(),\n)\n"), [1]);
  same(lines("PopScope(\n  canPop: false,\n  onPopInvoked: () {},\n  child: CheckoutForm(),\n)\n"), [1]);
  same(lines("PopScope(\n  canPop: false,\n  onPopInvoked: (_) {},\n  child: CheckoutForm(),\n)\n"), [1]);
  // A body that does something still quiets it.
  same(lines("PopScope(\n  canPop: false,\n  onPopInvokedWithResult: (didPop, result) { log(didPop); },\n  child: CheckoutForm(),\n)\n"), []);
});

test("an .xml file that declares the android namespace is scanned whatever its root (issue #752)", () => {
  const ns = 'xmlns:android="http://schemas.android.com/apk/res/android"';
  const body = [
    "",
    "    <ImageButton",
    '        android:src="@drawable/ic_menu_24"',
    '        android:contentDescription="@string/open_menu" />',
    "    <Button",
    '        android:text="Submit" />',
    "",
  ].join("\n");
  const found = (root) =>
    scanSource(`<${root} ${ns}>${body}</${root}>\n`, "res/layout/part_actions.xml", { kind: "mobile" }).map((f) => `${f.rule}:${f.line}`);

  const expected = found("LinearLayout");
  assert.deepStrictEqual(expected, ["drawer-nav:3", "vague-button:6"]);
  for (const root of ["merge", "ScrollView", "GridLayout", "TableLayout"]) {
    assert.deepStrictEqual(found(root), expected, root);
  }

  // Files the tag list already lets through are still read without the namespace.
  assert.deepStrictEqual(scanSource('<resources><item android:textSize="12dp"/></resources>\n', "a.xml").map((f) => f.rule), ["fixed-text-size"]);
  // XML with neither the namespace nor an Android tag is still skipped.
  assert.deepStrictEqual(scanSource('<project><item android:textSize="12dp"/></project>\n', "pom.xml"), []);
  assert.deepStrictEqual(scanSource('<svg><item android:textSize="12dp"/></svg>\n', "a.xml"), []);
    // A namespace that only appears inside a comment does not count.
  assert.deepStrictEqual(scanSource('<project><!-- xmlns:android="http://schemas.android.com/apk/res/android" --><item android:textSize="12dp"/></project>\n', "pom.xml"), []);
});

test("entrance-everywhere reads Animate.css entrance classes (issue #790)", () => {
  const entrances = (src, file = "index.html") => scanSource(src, file).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  const sections = (...classes) => classes.map((c, i) => `<section class="${c}">${i}</section>`).join("\n");

  // The example from the issue: Animate.css 4, reported once at the first.
  assert.deepStrictEqual(entrances(sections(
    "features animate__animated animate__fadeInUp",
    "pricing animate__animated animate__fadeInUp",
    "faq animate__animated animate__fadeInUp",
  )), [1]);
  assert.deepStrictEqual(entrances(sections(
    "animate__animated animate__fadeInDown",
    "animate__animated animate__fadeInLeft",
    "animate__animated animate__slideInRight",
  )), [1]);
  assert.deepStrictEqual(entrances(Array(3).fill('<section className={"animate__animated animate__fadeInUp"}>a</section>').join("\n"), "Page.tsx"), [1]);

  // Animate.css 3 class names, also with WOW.js's wow class.
  assert.deepStrictEqual(entrances(sections("animated fadeInUp", "animated fadeInDown", "animated slideInLeft")), [1]);
  assert.deepStrictEqual(entrances(sections("wow animated fadeInUp", "wow animated fadeInUp", "wow animated fadeInUp")), [1]);
  assert.deepStrictEqual(entrances(sections("wow fadeInUp", "wow fadeInUp", "wow slideInLeft")), [1]);

  // Effects that do not move the block stay quiet.
  assert.deepStrictEqual(entrances(sections("animate__animated animate__pulse", "animate__animated animate__zoomIn", "animate__animated animate__fadeIn")), []);
  assert.deepStrictEqual(entrances(sections("animated fadeIn", "animated zoomIn", "wow pulse")), []);

  // One or two such elements stay quiet.
  assert.deepStrictEqual(entrances(sections("animate__animated animate__fadeInUp", "animate__animated animate__fadeInUp")), []);
});

test("entrance-everywhere reads tailwindcss-animated fade-up classes (issue #1146)", () => {
  const entrances = (src, file = "index.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  const sections = (...classes) => classes.map((c, i) => `<section class="${c}">${i}</section>`).join("\n");

  // The examples from the issue, reported once at the first.
  assert.deepStrictEqual(entrances(sections("animate-fade-up", "animate-fade-up", "animate-fade-up")), [1]);
  assert.deepStrictEqual(entrances(sections(
    "intersect:animate-fade-up intersect-once",
    "intersect:animate-fade-up intersect-once",
    "intersect:animate-fade-up intersect-once",
  )), [1]);
  assert.deepStrictEqual(entrances(sections("animate-fade-down", "motion-safe:animate-fade-left", "md:animate-fade-right animate-delay-200")), [1]);
  assert.deepStrictEqual(entrances(Array(3).fill('<section className="py-24 animate-fade-up">a</section>').join("\n"), "Page.tsx"), [1]);

  // A fade with no slide, a hover or open-state animation, and other names stay quiet.
  assert.deepStrictEqual(entrances(sections("animate-fade", "animate-fade", "animate-fade")), []);
  assert.deepStrictEqual(entrances(sections("hover:animate-fade-up", "group-hover:animate-fade-up", "data-[state=open]:animate-fade-down")), []);
  assert.deepStrictEqual(entrances(sections("animate-fade-up-slow", "my-animate-fade-up", "animate-fade-upward")), []);

  // One or two such elements stay quiet.
  assert.deepStrictEqual(entrances(sections("animate-fade-up", "animate-fade-up")), []);
});

test("entrance-everywhere reads react-awesome-reveal and react-reveal entrances", () => {
  const lines = (src) => scanSource(src, "Page.tsx", { kind: "web" }).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  const three = (block) => [block, block, block].join("\n") + "\n";
  const awesome = 'import { Fade, Slide } from "react-awesome-reveal";\n';

  assert.deepStrictEqual(lines(awesome + three('<Fade direction="up" triggerOnce><section /></Fade>')), [2]);
  assert.deepStrictEqual(lines(awesome + three("<Slide><section /></Slide>")), [2]);
  assert.deepStrictEqual(lines('import Fade from "react-reveal/Fade";\n' + three("<Fade bottom><section /></Fade>")), [2]);
  // a plain fade does not move, two blocks are a choice, and a Fade of your own is not the library
  assert.deepStrictEqual(lines(awesome + three("<Fade triggerOnce><section /></Fade>")), []);
  assert.deepStrictEqual(lines(awesome + '<Fade direction="up"><section /></Fade>\n<Slide><section /></Slide>\n'), []);
  assert.deepStrictEqual(lines('import Fade from "./Fade";\n' + three("<Fade bottom><section /></Fade>")), []);
});

test("tracked-caps-label reads a Tailwind @apply eyebrow in a stylesheet", () => {
  const lines = (src, file = "app.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);
  assert.deepStrictEqual(lines(".eyebrow {\n  @apply text-xs uppercase tracking-widest;\n}\n"), [2]);
  assert.deepStrictEqual(lines(".eyebrow {\n  @apply uppercase tracking-[0.2em];\n}\n"), [2]);
  assert.deepStrictEqual(lines(".eyebrow {\n  @apply tracking-widest uppercase;\n}\n"), [2]);
  // Uppercase without tracking, tracking without uppercase, and normal-case are not the eyebrow.
  assert.deepStrictEqual(lines(".a {\n  @apply uppercase;\n}\n"), []);
  assert.deepStrictEqual(lines(".a {\n  @apply tracking-widest;\n}\n"), []);
  assert.deepStrictEqual(lines(".a {\n  @apply normal-case tracking-widest;\n}\n"), []);
  assert.deepStrictEqual(lines("th {\n  @apply text-xs uppercase tracking-wider;\n}\n"), []);
  assert.deepStrictEqual(lines(".fields thead th {\n  @apply uppercase tracking-wide;\n}\n"), []);
});


test("img-no-alt reads Chakra UI's <Avatar name> as the image's alt (issue #1147)", () => {
  const lines = (src) => scanSource(src, "Profile.tsx", { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // The issue's repro: Chakra renders name as the alt of its AvatarImage.
  assert.deepStrictEqual(lines('<Avatar name="Dan Abramov" src="https://bit.ly/dan-abramov" />\n'), []);
  assert.deepStrictEqual(lines('<Avatar name={user.name} src={user.avatarUrl} size="sm" />\n'), []);
  // MUI with alt stays quiet, as before.
  assert.deepStrictEqual(lines('<Avatar src="/a.png" alt="Ada" />\n'), []);
  // No alt and no name, or an empty name, still reports.
  assert.deepStrictEqual(lines('<Avatar src="/a.png" />\n'), [1]);
  assert.deepStrictEqual(lines('<Avatar name="" src="/a.png" />\n'), [1]);
  assert.deepStrictEqual(lines('<Avatar name={undefined} src="/a.png" />\n'), [1]);
  // name only counts on <Avatar> itself: a plain <img name> still needs alt.
  assert.deepStrictEqual(lines('<img name="hero" src="/a.png" />\n'), [1]);
  assert.deepStrictEqual(lines('<AvatarImage name="Ada" src="/a.png" />\n'), [1]);
  // A blank brace string, name inside another attribute, and MUI's Avatar (it passes alt, not name) still report.
  assert.deepStrictEqual(lines('<Avatar name={" "} src="/a.png" />\n'), [1]);
  assert.deepStrictEqual(lines(`<Avatar src="/a.png" title='profile name="Ada"' />\n`), [1]);
  assert.deepStrictEqual(lines('import { Avatar } from "@mui/material";\n<Avatar name="Ada" src="/a.png" />\n'), [2]);
  assert.deepStrictEqual(lines('import Avatar from "@mui/material/Avatar";\n<Avatar name="Ada" src="/a.png" />\n'), [2]);
  assert.deepStrictEqual(lines('import { Avatar } from "@chakra-ui/react";\n<Avatar name="Ada" src="/a.png" />\n'), []);
});

test("img-no-alt flags Vue :alt and v-bind:alt bound to undefined or null", () => {
  const lines = (src) => scanSource(src, "Hero.vue", { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  assert.deepStrictEqual(lines('<img src="/a.png" :alt="undefined" />\n'), [1]);
  assert.deepStrictEqual(lines('<img src="/a.png" :alt="null" />\n'), [1]);
  assert.deepStrictEqual(lines('<img src="/a.png" v-bind:alt="undefined" />\n'), [1]);
  assert.deepStrictEqual(lines('<img src="/a.png" :alt="label" />\n'), []);
  assert.deepStrictEqual(lines('<img src="/a.png" :alt="\'\'" />\n'), []);
});

test("focus-removed leaves an image and ::-moz-focus-inner alone", () => {
  const flags = (src, file = "a.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").length;
  for(const [src, file] of [
    ["img { border: 0; outline: none; }\n"],
    [".email td img.logo, .footer > img { outline: none; }\n"],
    ["button::-moz-focus-inner { outline: 0; }\n"],
    ['<img alt="Logo" src="logo.png" style="border:0;outline:none;">\n', "email.html"],
    ['const Logo = () => <img alt="" src={logo} style={{ outline: "none" }} />;\n', "Logo.tsx"],
    ['export const Head = () => <style>{`\n  img {\n    border: 0;\n    outline: none;\n  }\n`}</style>;\n', "EmailHead.tsx"],
    ["static styles = css`\n  .card img.logo { outline: none; }\n`;\n", "logo-card.ts"],
    ["static styles = css`\n  img {\n    border: ${b};\n    &:hover { opacity: 0.8; }\n    outline: none;\n  }\n`;\n", "logo-card.ts"],
  ]) {
    assert.strictEqual(flags(src, file), 0, src);
  }

  for(const [src, file] of [
    ["img, a { outline: none; }\n"],
    ["img:focus { outline: none; }\n"],
    ["img[tabindex] { outline: none; }\n"],
    [".img { outline: none; }\n"],
    ["img + a { outline: none; }\n"],
    ["@mixin img { outline: none; }\n", "a.scss"],
    ['const Zoom = (props) => <img alt="" {...props} style={{ outline: "none" }} />;\n', "Zoom.tsx"],
    ['<img alt="Zoom" tabindex="0" style="outline:none">\n', "a.html"],
    ['<a href="/"><img alt="Home" src="a.png"></a><a href="/x" style="outline:none">x</a>\n', "a.html"],
    ["static styles = css`\n  video,\n  img {\n    outline: none;\n  }\n`;\n", "player.ts"],
    ['export const Head = () => <style>{`\n  a {\n    outline: none;\n  }\n`}</style>;\n', "EmailHead.tsx"],
    ["const styles = css`a { /* img { */ outline: none; }`;\n", "a.ts"],
    ["const styles = css`button,\n" + " ".repeat(700) + "img { outline: none; }`;\n", "a.ts"],
    ["const styles = css`button, [data-label=\";\"] img { outline: none; }`;\n", "a.ts"],
    ['const B = () => <button style={{ content: `img {`, outline: "none" }}>x</button>;\n', "B.tsx"],
    ["const B = () => <button style={{ content: `img {`, outline: 0 }}>x</button>;\n", "B.tsx"],
    ["static styles = css`button, .${cls} img { outline: none; }`;\n", "a.ts"],
    ["static styles = css`button, .${({ a: 'x' }).a} img { outline: none; }`;\n", "a.ts"],
  ]) {
    assert.strictEqual(flags(src, file), 1, src);
  }
});

test("focus-removed skips the focus-visible polyfill's own rule", () => {
  const lines = (src, file = "app.css") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  // The polyfill puts .focus-visible (or data-focus-visible-added) on an element focused from the
  // keyboard, and .js-focus-visible (or data-js-focus-visible) on the root once it has loaded.
  assert.deepStrictEqual(lines(".js-focus-visible :focus:not(.focus-visible) {\n  outline: none;\n}\n"), []);
  assert.deepStrictEqual(lines(".js-focus-visible :focus:not([data-focus-visible-added]) {\n  outline: 0;\n}\n"), []);
  assert.deepStrictEqual(lines("[data-js-focus-visible] button:focus:not(.focus-visible) {\n  outline: none;\n}\n"), []);
  // Without the root class the rule runs before, or without, the polyfill and hides every focus ring.
  assert.deepStrictEqual(lines(":focus:not(.focus-visible) {\n  outline: none;\n}\n"), [2]);
  // A class that only starts with focus-visible is another class.
  assert.deepStrictEqual(lines(".js-focus-visible :focus:not(.focus-visible-ring) {\n  outline: none;\n}\n"), [2]);
  // Each selector of a list needs its own exemption.
  assert.deepStrictEqual(lines(".js-focus-visible :focus:not(.focus-visible), a:focus {\n  outline: none;\n}\n"), [2]);
});

test("placeholder-label reads HTML tag and attribute names in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "placeholder-label").map((f) => f.line);
  // HTML names are case-insensitive: <INPUT PLACEHOLDER> is a field labelled only by its placeholder.
  assert.deepStrictEqual(lines('<INPUT TYPE="email" PLACEHOLDER="Email">\n'), [1]);
  assert.deepStrictEqual(lines('<TEXTAREA PLACEHOLDER="Message"></TEXTAREA>\n', "page.htm"), [1]);
  // ARIA-LABEL=, <LABEL FOR> and ID= label the field, as their lowercase forms do.
  assert.deepStrictEqual(lines('<input type="email" placeholder="Email" ARIA-LABEL="Email">\n'), []);
  assert.deepStrictEqual(lines('<LABEL FOR="email">Email</LABEL>\n<INPUT ID="email" PLACEHOLDER="you@example.com">\n'), []);
  assert.deepStrictEqual(lines('<LABEL>Email <INPUT PLACEHOLDER="you@example.com"></LABEL>\n'), []);
  // A quoted value keeps its case and is still only a value.
  assert.deepStrictEqual(lines('<input title="ARIA-LABEL=Email" placeholder="Email">\n'), [1]);
});

test("clickable-div reads HTML tag and attribute names in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  // HTML names are case-insensitive: <DIV ONCLICK> is a clickable div.
  assert.deepStrictEqual(lines('<DIV ONCLICK="openMenu()">Menu</DIV>\n'), [1]);
  assert.deepStrictEqual(lines('<SPAN ONCLICK="openMenu()">Menu</SPAN>\n', "page.htm"), [1]);
  // ROLE= and TABINDEX= make it a keyboard control, as role= and tabindex= do.
  assert.deepStrictEqual(lines('<div onclick="openMenu()" ROLE="button" TABINDEX="0">Menu</div>\n'), []);
  assert.deepStrictEqual(lines('<A HREF="/menu" ONCLICK="track()">Menu</A>\n'), []);
  // A quoted value keeps its case and is still only a value.
  assert.deepStrictEqual(lines('<div title="ROLE=button TABINDEX=0" onclick="openMenu()">Menu</div>\n'), [1]);
  // An Angular template keeps its camelCase names: routerLink still gives the anchor an href.
  assert.deepStrictEqual(lines('<a routerLink="/menu" (click)="track()">Menu</a>\n', "nav.component.html"), []);
  // In JSX, <Div> is a component of its own.
  assert.deepStrictEqual(lines('export const A = () => <Div onClick={open}>Menu</Div>;\n', "A.tsx"), []);
});

test("img-no-alt reads HTML tag and attribute names in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "img-no-alt").map((f) => f.line);
  // HTML names are case-insensitive: <IMG> is an image, and ALT= is its alt.
  assert.deepStrictEqual(lines('<IMG SRC="hero.png">\n'), [1]);
  assert.deepStrictEqual(lines('<IMG SRC="hero.png">\n', "page.htm"), [1]);
  assert.deepStrictEqual(lines('<img src="hero.png" ALT="Our team">\n'), []);
  assert.deepStrictEqual(lines('<IMG SRC="hero.png" ALT="">\n'), []);
  assert.deepStrictEqual(lines('<img src="hero.png" ARIA-HIDDEN="true">\n'), []);
  assert.deepStrictEqual(lines('<IMG SRC="hero.png">\n', "page.twig"), [1]);
  // A quoted value keeps its case and is still only a value.
  assert.deepStrictEqual(lines('<img src="hero.png" title="ALT=Team">\n'), [1]);
  // An Angular template keeps its camelCase names, such as NgOptimizedImage's ngSrc.
  assert.deepStrictEqual(lines('<img ngSrc="hero.png" [alt]="name">\n', "hero.component.html"), []);
  // In JSX, <Img> is a component of its own, not an <img>.
  assert.deepStrictEqual(lines('export const A = () => <Img src="hero.png" />;\n', "A.tsx"), []);
});

test("static-badge reads HTML tag and attribute names in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "static-badge").map((f) => f.line);
  // HTML names are case-insensitive: <SPAN CLASS="badge">New</SPAN> is the same badge.
  assert.deepStrictEqual(lines('<span class="badge">New</span>\n'), [1]);
  assert.deepStrictEqual(lines('<SPAN CLASS="badge">New</SPAN>\n'), [1]);
  assert.deepStrictEqual(lines('<ION-BADGE>Beta</ION-BADGE>\n', "page.htm"), lines("<ion-badge>Beta</ion-badge>\n", "page.htm"));
  // Rails and Laravel HTML templates are HTML too.
  assert.deepStrictEqual(lines('<SPAN CLASS="badge">New</SPAN>\n', "page.html.erb"), [1]);
  assert.deepStrictEqual(lines('<SPAN CLASS="badge">New</SPAN>\n', "page.blade.php"), [1]);
  // A badge with a count in it stays quiet in any case.
  assert.deepStrictEqual(lines('<SPAN CLASS="badge">3</SPAN>\n'), []);
  // Prop-based badges with earlier JSX expressions containing < or >.
  assert.deepStrictEqual(lines('<Chip onClick={() => open(true)} label="New" />\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(lines('<Chip disabled={count > 0} label="Beta" />\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(lines('<Chip icon={<Star />} label="Hot" />\n', "Card.tsx"), [1]);
});

test("decorative-numbering reads HTML tag and attribute names in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "decorative-numbering").map((f) => f.line);
  const steps = "<div><span>01</span><h3>Plan</h3></div><div><span>02</span><h3>Build</h3></div><div><span>03</span><h3>Ship</h3></div>\n";
  // HTML names are case-insensitive: 01, 02, 03 over <H3> headings number them the same way.
  assert.notDeepStrictEqual(lines(steps), []);
  assert.deepStrictEqual(lines(steps.toUpperCase()), lines(steps));
  assert.deepStrictEqual(
    lines('<div><span>{"01"}</span><h3>Plan</h3></div><div><span>{\'02\'}</span><h3>Build</h3></div>\n', "Card.tsx"),
    [1],
  );
  // Numbers with no heading after them stay quiet in any case.
  assert.deepStrictEqual(lines("<DIV><SPAN>01</SPAN></DIV>\n"), []);
});

test("clickable-div leaves a handler that only stops the event alone", () => {
  const flags = (src, file = "a.tsx") => scanSource(`${src}\n`, file, { kind: "web" }).filter((f) => f.rule === "clickable-div").length;
  for(const [src, file] of [
    ["<div onClick={(e) => e.stopPropagation()}>x</div>"],
    ["<div onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}>x</div>"],
    ["<td onClick={e => { e.preventDefault(); e.stopPropagation(); }}>x</td>"],
    ['<div (click)="$event.stopPropagation()">x</div>', "a.component.html"],
    ['<div onclick="event.stopPropagation()">x</div>', "a.html"],
  ]) {
    assert.strictEqual(flags(src, file), 0, src);
  }

  for(const [src, file] of [
    ["<div onClick={(e) => { e.stopPropagation(); open(); }}>x</div>"],
    ["<div onClick={(e) => e.stopPropagation() || open()}>x</div>"],
    ["<div onClick={open} icon={<Icon onClick={(e) => e.stopPropagation()} />}>x</div>"],
    ["<div onClick={stopPropagation}>x</div>"],
    ['<span className="cursor-pointer" onClick={(e) => e.stopPropagation()}>x</span>'],
    ['<span role="button" onClick={(e) => e.stopPropagation()}>x</span>'],
    ['<div (click)="$event.stopPropagation(); open()">x</div>', "a.component.html"],
  ]) {
    assert.strictEqual(flags(src, file), 1, src);
  }
});

test("clickable-div reads an unquoted role value in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  // An unquoted value keeps its case, and role=BUTTON is still a button role.
  assert.deepStrictEqual(lines('<div role=BUTTON tabindex=0 onclick="go()" onkeydown="key(event)">Go</div>\n'), []);
  assert.deepStrictEqual(lines('<div role=button tabindex=0 onclick="go()" onkeydown="key(event)">Go</div>\n'), []);
});

test("accent-word reads HTML tag and attribute names in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "accent-word").map((f) => f.line);
  // HTML names are case-insensitive: <H1> with a colored <SPAN> is a heading with an accent word.
  assert.deepStrictEqual(lines('<h1>Ship invoices <span class="text-indigo-600">faster</span></h1>\n'), [1]);
  assert.deepStrictEqual(lines('<H1>Ship invoices <SPAN CLASS="text-indigo-600">faster</SPAN></H1>\n'), [1]);
  assert.deepStrictEqual(lines('<H2>Ship invoices <EM CLASS="text-indigo-600">faster</EM></H2>\n', "page.htm"), [1]);
  // A mixed-case attribute name is still the class attribute.
  assert.deepStrictEqual(lines('<h1>Ship invoices <span ClAsS="text-indigo-600">faster</span></h1>\n'), [1]);
  // An unquoted value keeps its case: id=SR-ONLY is not the sr-only class, so the accent is reported.
  assert.deepStrictEqual(lines('<h1>Ship <span class="text-indigo-600" id=SR-ONLY>faster</span> now</h1>\n'), [1]);
  // An attribute named like an exclusion class is not that class, and data-class is not the class.
  assert.deepStrictEqual(lines('<h1>Ship <span DATA-SR-ONLY="false" class="text-indigo-600">faster</span></h1>\n'), [1]);
  assert.deepStrictEqual(lines('<h1>Ship <span data-CLASS="muted" class="text-indigo-600">faster</span></h1>\n'), [1]);
  assert.deepStrictEqual(lines('<h1>Ship <span data-CLASS="text-indigo-600">faster</span></h1>\n'), []);
  // A heading with no accent stays quiet in any case.
  assert.deepStrictEqual(lines("<H1>Ship invoices faster</H1>\n"), []);
});

test("nested-cards does not read a TypeScript type argument as a card", () => {
  const flags = (src) => scanSource(src, "Deck.tsx", { kind: "web" }).filter((f) => f.rule === "nested-cards").length;
  assert.strictEqual(flags("const [card, setCard] = useState<Card>();\nreturn <Card>{card.name}</Card>;\n"), 0);
  assert.strictEqual(flags("const a: Options<Card> = {};\nconst b: Options<Card> = {};\n"), 0);
  assert.strictEqual(flags("const [card, setCard] = useState<Card>();\nreturn <Card><Card>Pro</Card></Card>;\n"), 1);
  assert.strictEqual(flags("return<Card><Card>Pro</Card></Card>;\n"), 1);
  assert.strictEqual(flags("return <Card>\n  <p>Pro</p>\n  <Card>Team</Card>\n</Card>;\n"), 1);
});

test("nested-cards reads HTML tag and attribute names in any case", () => {
  const lines = (src, file = "index.html") =>
    scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  // HTML names are case-insensitive: <ION-CARD> inside <ION-CARD> is a card in a card.
  assert.notDeepStrictEqual(
    lines("<ion-card>\n  <ion-card-content>\n    <ion-card>\n      <ion-card-content>Inner</ion-card-content>\n    </ion-card>\n  </ion-card-content>\n</ion-card>\n"),
    [],
  );
  assert.deepStrictEqual(
    lines("<ION-CARD>\n  <ION-CARD-CONTENT>\n    <ION-CARD>\n      <ION-CARD-CONTENT>Inner</ION-CARD-CONTENT>\n    </ION-CARD>\n  </ION-CARD-CONTENT>\n</ION-CARD>\n"),
    lines("<ion-card>\n  <ion-card-content>\n    <ion-card>\n      <ion-card-content>Inner</ion-card-content>\n    </ion-card>\n  </ion-card-content>\n</ion-card>\n"),
  );
  assert.notDeepStrictEqual(
    lines('<DIV CLASS="card rounded-xl border p-6 shadow"><DIV CLASS="card rounded-xl border p-6 shadow">x</DIV></DIV>\n'),
    [],
  );
  // A single card is not nested, in any case.
  assert.deepStrictEqual(lines('<DIV CLASS="card rounded-xl border p-6 shadow">x</DIV>\n'), []);
});
