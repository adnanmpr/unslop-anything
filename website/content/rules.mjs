export const families = {
  'looks-generated': { name: 'Looks generated', about: 'The purple look, and the calm white one that replaced it.' },
  truthfulness: { name: 'Not true', about: 'Numbers, people and claims nobody supplied.' },
  accessibility: { name: 'Shuts people out', about: 'Controls a keyboard, a screen reader or large text cannot use.' },
  copy: { name: 'Says nothing', about: 'Words that fill the space where information goes.' },
  motion: { name: 'Moves too much', about: 'Animation by habit, and content that waits for it.' },
  'native-fit': { name: 'Website in a phone', about: 'Patterns that fight the platform the app runs on.' },
  interaction: { name: 'Gets in the way', about: 'Screens that cover what you are typing in.' },
  performance: { name: 'Will feel slow', about: 'Code that costs more as the data grows.' },
}

export const pages = {
  'slop-gradient': {
    title: 'Purple gradients',
    why: 'Purple to pink is what a model picks when the brief says nothing about color. It says nothing about your product either.',
    file: 'Hero.tsx', bad: `<header className="bg-gradient-to-r from-purple-600 to-pink-500">
  <h1>Zones</h1>
</header>`, good: `<header className="bg-surface">
  <h1>Zones</h1>
</header>` },
  'gradient-text': {
    title: 'Gradient text',
    why: 'A gradient inside letters lowers contrast on part of the word and turns the heading into decoration.',
    file: 'hero.css', bad: `.title {
  background: linear-gradient(90deg, #0f766e, #84cc16);
  -webkit-background-clip: text;
  color: transparent;
}`, good: `.title {
  color: var(--text);
  font-weight: 700;
}` },
  'template-theme': {
    title: 'The template’s own theme',
    why: 'New Flutter and Android Studio projects start purple so you can see that theming works. Shipping that purple says nobody chose a color.',
    file: 'main.dart', kind: 'mobile', bad: `theme: ThemeData(
  colorScheme: ColorScheme.fromSeed(seedColor: Colors.deepPurple),
),`, good: `theme: ThemeData(
  colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0B6E4F)),
),` },
  'default-accent': {
    after: '4.0.0',
    title: 'Tailwind indigo as the brand',
    why: 'Indigo 600 is the accent in most Tailwind examples, so it is the accent in most generated pages. If it is your brand, record it and the rule stays quiet.',
    file: 'theme.css', bad: `:root {
  --primary: #4f46e5;
}`, good: `:root {
  --primary: #0b6e4f;
}` },
  'default-font': {
    title: 'Inter as the only font',
    why: 'Inter is a good typeface and the default of generated pages. When it is the only voice on the page, the page sounds like all the others.',
    file: 'base.css', bad: `body {
  font-family: Inter, sans-serif;
}`, good: `body {
  font-family: system-ui, sans-serif;
}` },
  'glow-shadow': {
    title: 'Glowing shadows',
    why: 'A shadow explains which surface sits on top. Tinted purple, it only glows.',
    file: 'card.css', bad: `.card {
  box-shadow: 0 12px 40px rgba(124, 58, 237, 0.45);
}`, good: `.card {
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}` },
  'status-dot': {
    title: 'Dots that mean nothing',
    why: 'A dot beside every label looks like status but reports none. People who cannot tell the colors apart get nothing at all.',
    file: 'Row.tsx', bad: `<li>
  <span className="h-2 w-2 rounded-full bg-green-500" />
  Kitchen
</li>`, good: `<li>
  Kitchen <span>Offline since 14:02</span>
</li>` },
  'nested-cards': {
    title: 'Cards inside cards',
    why: 'Each border says “this belongs together”. Three of them around one number say it three times and leave less room for the number.',
    file: 'Summary.tsx', bad: `<Card>
  <Card>
    <p>3 orders today</p>
  </Card>
</Card>`, good: `<section>
  <h2>Today</h2>
  <p>3 orders</p>
</section>` },
  'glass-everywhere': {
    title: 'Glass on everything',
    why: 'Blur works behind a bar, where content scrolls under it. On content it costs contrast and battery.',
    file: 'panel.css', bad: `.header { backdrop-filter: blur(20px); }
.card { backdrop-filter: blur(20px); }
.sidebar { backdrop-filter: blur(20px); }
.footer { backdrop-filter: blur(20px); }`, good: `.header { backdrop-filter: blur(20px); }
.card { background: var(--surface); }` },
  'sparkle-icon': {
    title: 'Sparkle icons',
    why: 'A sparkle does not say what the button does. It says a model is involved, which is rarely what the person came for.',
    file: 'Toolbar.tsx', bad: `<button aria-label="Generate">
  <Sparkles />
</button>`, good: `<button>
  Suggest a title
</button>` },
  'default-lucide': {
    title: 'Lucide’s stock feature icons',
    why: 'Zap for fast, Shield for safe, Rocket for launch. The set is fine. The moods are what every generated feature grid uses.',
    file: 'Features.tsx', bad: `import { Zap, Shield, Rocket } from "lucide-react";

export const Features = () => (
  <ul>
    <li><Zap /> Fast</li>
  </ul>
);`, good: `import { Truck } from "lucide-react";

export const Delivery = () => (
  <p><Truck size={20} strokeWidth={1.5} /> Leaves at 16:00</p>
);` },
  'emoji-icon': {
    title: 'Emoji as icons',
    why: 'An emoji looks different on every phone, ignores your colors and is read aloud by its Unicode name.',
    file: 'Menu.tsx', bad: `<button>🚀 Deploy</button>`, good: `<button>Deploy</button>` },
  'tracked-caps-label': {
    title: 'Tiny spaced capitals',
    why: 'The small label in wide capitals above every section repeats the heading and is the hardest text on the page to read.',
    file: 'Section.tsx', bad: `<p className="text-xs uppercase tracking-widest">Overview</p>
<h2>Orders this week</h2>`, good: `<h2>Orders this week</h2>` },
  'icon-tile': {
    title: 'An icon in a tinted square',
    why: 'The square makes every row start with the same shape, so the icon stops helping you find anything.',
    file: 'Setting.tsx', bad: `<div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
  <Bell />
</div>`, good: `<p className="flex gap-2">
  <Bell /> Order updates
</p>` },
  'decorative-blob': {
    title: 'Blurred blobs',
    why: 'A blurred circle behind the headline fills the place where the product could be.',
    file: 'Hero.tsx', bad: `<div className="absolute -top-20 h-72 w-72 rounded-full bg-purple-500 blur-3xl" />`, good: `<img src="/orders-screen.png" alt="Today’s orders with two marked late" />` },
  'accent-word': {
    title: 'One colored word in the headline',
    why: 'Coloring one word is how a template adds emphasis without deciding what matters.',
    file: 'Hero.tsx', bad: `<h1>
  Bread, <span className="text-orange-600">reimagined</span>
</h1>`, good: `<h1>Warm bread at seven, every day</h1>` },
  'template-punctuation': {
    title: 'Middle dots and glued arrows',
    why: '“Design · 5 min · Tuesday” and “Learn more →” are layout done with punctuation. A screen reader reads the punctuation.',
    file: 'Post.tsx', bad: `<a href="/post">Learn more →</a>`, good: `<a href="/post">Read how the ovens were rebuilt</a>` },
  'edge-stripe': {
    title: 'The colored stripe down one side',
    why: 'A thick stripe on a rounded card says “important” without saying why. Four in a row say nothing.',
    file: 'card.css', bad: `.card {
  padding: 16px;
  border-left: 4px solid #0b6e4f;
  border-radius: 12px;
  background: white;
}`, good: `.card {
  padding: 16px;
  border-radius: 12px;
  background: white;
}` },
  'static-badge': {
    title: '“New” badges that never expire',
    why: 'If nothing in the code can turn the badge off, it will still say New next year.',
    file: 'Nav.tsx', bad: `<a href="/reports">Reports <Badge>New</Badge></a>`, good: `<a href="/reports">Reports {isNew(reports.releasedAt) && <Badge>New</Badge>}</a>` },
  'decorative-numbering': {
    title: '01, 02, 03 on things that are not steps',
    why: 'Numbers promise an order. Features have none.',
    file: 'Features.tsx', bad: `<div><span>01</span><h3>Search</h3></div>
<div><span>02</span><h3>Export</h3></div>
<div><span>03</span><h3>Share</h3></div>`, good: `<h3>Search</h3>
<h3>Export</h3>
<h3>Share</h3>` },
  'heavy-weight': {
    title: 'Black weight in app screens',
    why: 'Weight 900 is for posters. On a settings screen every heading shouts and none of them leads.',
    file: 'Title.tsx', kind: 'mobile', bad: `<Text style={{ fontWeight: "900", fontSize: 28 }}>Settings</Text>`, good: `<Text style={{ fontWeight: "600", fontSize: 28 }}>Settings</Text>` },
  'off-grid-spacing': {
    title: 'Spacing picked by eye',
    why: 'One 13px margin is invisible. Forty of them are why the screen feels slightly off everywhere.',
    file: 'Row.tsx', bad: `<div className="mt-[13px] gap-[7px]">…</div>`, good: `<div className="mt-3 gap-2">…</div>` },
  'token-sprawl': {
    after: '4.0.0',
    title: 'Nine corner radii',
    why: 'When every component picks its own corner, nothing looks like it came from the same hand.',
    file: 'app.css', bad: `.a { border-radius: 6px }
.b { border-radius: 7px }
.c { border-radius: 9px }
.d { border-radius: 10px }
.e { border-radius: 11px }
.f { border-radius: 13px }
.g { border-radius: 14px }
.h { border-radius: 18px }
.i { border-radius: 22px }`, good: `.control { border-radius: 8px }
.surface { border-radius: 16px }` },
  'unverified-claim': {
    title: 'Claims nobody checked',
    why: 'A made-up customer count is a lie with good typography. Someone will ask where it came from.',
    file: 'Hero.tsx', bad: `<p>Trusted by 10,000+ teams</p>`, good: `<p>Used by the dispatch desk at three depots</p>` },
  'invented-stat': {
    title: 'Hard-coded statistics',
    why: 'A number typed into the markup never changes, and people make decisions from it.',
    file: 'Dashboard.tsx', bad: `<Stat label="Uptime" value="99.9%" />`, good: `<Stat label="Uptime" value={formatPercent(uptime)} />` },
  'placeholder-content': {
    title: 'Placeholder people and Lorem ipsum',
    why: 'A stock face beside a quote tells visitors the quote is made up too.',
    file: 'Quotes.tsx', bad: `<img src="https://i.pravatar.cc/80" alt="Customer" />
<p>John Doe, Acme Inc</p>`, good: `<p>Waiting for a real quote from the first customer</p>` },
  'fixed-text-size': {
    title: 'Text that ignores the user’s size',
    why: 'People who need larger text have already asked the system for it. Fixed sizes refuse.',
    file: 'Label.swift', kind: 'mobile', bad: `Text("Next delivery")
    .font(.system(size: 13))`, good: `Text("Next delivery")
    .font(.footnote)` },
  'clickable-div': {
    title: 'A div dressed as a button',
    why: 'You can click it. You cannot reach it with Tab, press it with Enter, or hear that it is a button.',
    file: 'Row.tsx', bad: `<div onClick={open}>Open order</div>`, good: `<button onClick={open}>Open order</button>` },
  'focus-removed': {
    title: 'The focus ring, removed',
    why: 'Without a focus ring, someone on a keyboard is pressing Enter and hoping.',
    file: 'form.css', bad: `button:focus {
  outline: none;
}`, good: `button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}` },
  'img-no-alt': {
    title: 'Images without alt text',
    why: 'A screen reader reads the file name instead. Empty alt text is right for decoration, and missing alt text never is.',
    file: 'Loaf.tsx', bad: `<img src="/img/loaf-3.jpg" />`, good: `<img src="/img/loaf-3.jpg" alt="Sourdough with an open crumb" />` },
  'placeholder-label': {
    title: 'Placeholders used as labels',
    why: 'The label disappears at the first letter, which is when people look up to check what the field was.',
    file: 'Form.tsx', bad: `<input type="email" placeholder="Email address" />`, good: `<label>
  Email address
  <input type="email" autoComplete="email" />
</label>` },
  'zoom-disabled': {
    title: 'Pinch zoom turned off',
    why: 'It is usually added to stop a phone from zooming into a small input. Make the input 16px instead.',
    file: 'index.html', bad: `<meta name="viewport" content="width=device-width, user-scalable=no">`, good: `<meta name="viewport" content="width=device-width, initial-scale=1">` },
  'hover-no-focus': {
    title: 'Hover without focus',
    why: 'If the button answers the mouse but not the keyboard, half the feedback is missing for the people who need it most.',
    file: 'button.css', bad: `button:hover {
  background: #0b6e4f;
}`, good: `button:hover,
button:focus-visible {
  background: #0b6e4f;
}` },
  'oops-error': {
    title: 'Oops! Something went wrong',
    why: 'It tells people that you know and will not say. Name what failed and what they can do now.',
    file: 'Error.tsx', bad: `<p>Oops! Something went wrong.</p>`, good: `<p>The card was declined. Try another card or pay at pickup.</p>` },
  'buzzword-copy': {
    title: 'Unlock your potential',
    why: 'Seamless, effortless, supercharge. Take the word out and nothing is lost, so take the word out.',
    file: 'Hero.tsx', bad: `<p>Unlock your potential with seamless scheduling</p>`, good: `<p>Move a shift and everyone on it gets a text</p>` },
  'welcome-back': {
    title: 'Welcome back!',
    why: 'The best spot on the screen goes to a greeting, and the thing they opened the app for starts below it.',
    file: 'Home.tsx', bad: `<h1>Welcome back, Alex!</h1>`, good: `<h1>3 loads are late</h1>` },
  'vague-button': {
    title: 'Submit',
    why: 'The label is the last chance to say what is about to happen. “Submit” says a form exists.',
    file: 'Form.tsx', bad: `<button type="submit">Submit</button>`, good: `<button type="submit">Reserve my loaf</button>` },
  'narrated-ui': {
    title: 'Copy that explains the page',
    why: 'If the form needs a sentence to say it is a form, fix the form.',
    file: 'Contact.tsx', bad: `<p>Fill out the form below to get in touch with us.</p>`, good: `<h1>Ask about an order</h1>` },
  'reassurance-note': {
    title: 'No credit card required',
    why: 'Under every button it reads as a reflex. If it is a real policy, put it where people decide, with the terms.',
    file: 'Cta.tsx', bad: `<p>No credit card required</p>`, good: `<p>Free for one bakery. The second one is €9 a month.</p>` },
  'staccato-slogan': {
    title: 'Plan. Track. Ship.',
    why: 'Three verbs and three periods fit any product ever made, which is the problem.',
    file: 'Hero.tsx', bad: `<h1>Plan. Track. Ship.</h1>`, good: `<h1>See which truck is late before the customer calls</h1>` },
  'em-dash': {
    title: 'Em dashes in button-sized copy',
    why: 'In a label or a tagline the long dash glues two thoughts together. A period or a comma separates them.',
    file: 'Hero.tsx', bad: `<p>Fast delivery — always on time</p>`, good: `<p>Delivered before noon, or the bread is free</p>` },
  'transition-all': {
    title: 'transition: all',
    why: 'It animates whatever changes, including layout and color during a theme switch, and nobody asked for those.',
    file: 'button.css', bad: `.button {
  transition: all 0.3s;
}`, good: `.button {
  transition: background-color 0.15s;
}` },
  'hover-scale': {
    title: 'Cards that grow on hover',
    why: 'The text blurs while it scales, the neighbors look pushed, and nothing new is revealed.',
    file: 'Card.tsx', bad: `<div className="rounded-xl border transition-transform hover:scale-105">…</div>`, good: `<div className="rounded-xl border hover:bg-neutral-50">…</div>` },
  'decorative-pulse': {
    title: 'Things that pulse forever',
    why: 'Motion at the edge of vision pulls the eye back every second. Save it for what is really live or loading.',
    file: 'Badge.tsx', bad: `<span className="animate-ping rounded-full bg-red-500" />`, good: `<span>Recording, 02:14</span>` },
  'reduced-motion': {
    title: 'No reduced-motion fallback',
    why: 'For some people a sliding panel means nausea. They have already switched motion off in the system settings.',
    file: 'panel.css', bad: `.panel {
  animation: slide 0.4s ease-out;
}
@keyframes slide {
  from { transform: translateX(100%) }
}`, good: `.panel {
  animation: slide 0.4s ease-out;
}
@keyframes slide {
  from { transform: translateX(100%) }
}
@media (prefers-reduced-motion: reduce) {
  .panel { animation: none }
}` },
  'entrance-everywhere': {
    title: 'Everything fades in',
    why: 'When every section slides up as you scroll, reading waits for the animation.',
    file: 'Page.tsx', bad: `<motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>One</motion.section>
<motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>Two</motion.section>
<motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>Three</motion.section>
<motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>Four</motion.section>`, good: `<section>One</section>
<section>Two</section>
<section>Three</section>` },
  'hidden-at-rest': {
    title: 'Content hidden until a script runs',
    why: 'If the script is late, blocked or broken, the page is blank and nobody gets an error.',
    file: 'reveal.css', bad: `.reveal {
  opacity: 0;
  transform: translateY(20px);
  transition: opacity 0.4s, transform 0.4s;
}
.reveal.visible {
  opacity: 1;
  transform: none;
}`, good: `.js .reveal {
  opacity: 0;
}
.js .reveal.visible {
  opacity: 1;
}` },
  'animate-layout': {
    title: 'Animated width and height',
    why: 'The browser lays the page out again on every frame, and slow phones drop those frames.',
    file: 'bar.css', bad: `.bar {
  transition: width 0.3s;
}`, good: `.bar {
  transform-origin: left;
  transition: transform 0.3s;
}` },
  'count-up': {
    title: 'Numbers that count up from zero',
    why: 'For a second and a half the page shows a number that is wrong.',
    file: 'Stat.tsx', bad: `<CountUp end={4210} duration={2} />`, good: `<p>{orders.length} orders</p>` },
  'back-gesture': {
    title: 'The back gesture, switched off',
    why: 'Swiping back is how people leave a screen without thinking. Take it away and the app feels stuck.',
    file: 'Screens.tsx', kind: 'mobile', bad: `<Stack.Screen name="Order" options={{ gestureEnabled: false }} />`, good: `<Stack.Screen name="Order" />` },
  'drawer-nav': {
    title: 'A hamburger menu in an app',
    why: 'It hides the three places people go most behind a tap in the corner a thumb cannot reach.',
    file: 'App.tsx', kind: 'mobile', bad: `import { createDrawerNavigator } from "@react-navigation/drawer";

const Drawer = createDrawerNavigator();`, good: `import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";

const Tab = createBottomTabNavigator();` },
  'breadcrumbs-in-app': {
    title: 'Breadcrumbs in a phone app',
    why: 'A phone app has a title and a back button. A trail of links is how a website says where you are.',
    file: 'Order.tsx', kind: 'mobile', bad: `<Breadcrumbs>
  <Text>Home</Text>
  <Text>Orders</Text>
</Breadcrumbs>`, good: `<Stack.Screen options={{ title: "Order 1042" }} />` },
  'hover-only': {
    title: 'Hover in a touch app',
    why: 'Nobody hovers on a phone, so whatever hides behind it is not there.',
    file: 'Row.tsx', kind: 'mobile', bad: `<button className="opacity-0 group-hover:opacity-100">Delete</button>`, good: `<button>Delete</button>` },
  'safe-area-off': {
    title: 'Content under the notch',
    why: 'Backgrounds may run to the edge of the glass. Text and buttons may not.',
    file: 'Home.swift', kind: 'mobile', bad: `VStack {
    Text("Today")
}
.ignoresSafeArea()`, good: `VStack {
    Text("Today")
}
.background(Color.surface.ignoresSafeArea())` },
  'rtl-physical': {
    title: 'Left and right on a right-to-left page',
    why: 'In Arabic, Persian, Urdu and Hebrew the start of the line is on the right. “margin-left” does not know that.',
    file: 'page.html', bad: `<html dir="rtl" lang="ar">
<div class="ml-4 text-left">الطلبات</div>
</html>`, good: `<html dir="rtl" lang="ar">
<div class="ms-4 text-start">الطلبات</div>
</html>` },
  'keyboard-cover': {
    title: 'The keyboard covers the field',
    why: 'People type blind, or close the keyboard to check what they typed.',
    file: 'LoginScreen.tsx', kind: 'mobile', bad: `import { View, TextInput } from "react-native";

export function LoginScreen() {
  return (
    <View>
      <TextInput accessibilityLabel="Email" />
    </View>
  );
}`, good: `import { KeyboardAvoidingView, TextInput } from "react-native";

export function LoginScreen() {
  return (
    <KeyboardAvoidingView behavior="padding">
      <TextInput accessibilityLabel="Email" />
    </KeyboardAvoidingView>
  );
}` },
  'unvirtualized-list': {
    title: 'Every row rendered at once',
    why: 'Twenty rows are fine. Two thousand rows make the first scroll stutter, and lists only grow.',
    file: 'Orders.tsx', kind: 'mobile', bad: `<ScrollView>
  {orders.map((order) => (
    <OrderRow key={order.id} order={order} />
  ))}
</ScrollView>`, good: `<FlatList
  data={orders}
  keyExtractor={(order) => order.id}
  renderItem={({ item }) => <OrderRow order={item} />}
/>` },
}
